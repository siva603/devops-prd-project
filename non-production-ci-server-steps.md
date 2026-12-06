# Non-Production CI Pipeline — Complete Ubuntu Server Execution Guide

End-to-end production-style manual runbook on Ubuntu EC2 mirroring every stage of the CI workflow, using the exact commands, sequence, and configuration verified on the server.

---

## Pipeline Flow Overview

```text
STEP 1
GitHub Repository
        ↓
Download / Clone Source Code
        ↓
STEP 2
Verify the required branch and commit
        ↓
STEP 3
Dependency Vulnerability Scan
        ↓
OWASP Dependency-Check
        ↓
STEP 4
Unit Testing
        ↓
Node.js Tests
        ↓
STEP 5
Code Quality & SAST
        ↓
TypeScript Check
node --check
Trivy Config
SonarQube
        ↓
STEP 6
Application Build
        ↓
TypeScript compilation
React production build
        ↓
STEP 7
Docker Image Build
        ↓
Source/Application + Runtime
        ↓
Docker Image
        ↓
STEP 8
Docker Image Security Scan
        ↓
Trivy Image Scan
        ↓
STEP 9
AWS Authentication
        ↓
AWS IAM
        ↓
STEP 10
Push Docker Images
        ↓
Amazon ECR
        ↓
DONE
```

---

## STEP 1 & STEP 2 — Clone GitHub Repository

```bash
git clone https://github.com/siva603/devops-prd-project.git
```

---

## STEP 3 — Dependency Vulnerability Scan (`owasp/dependency-check`)

```text
STEP 3A
Install Docker
   ↓
Verify Docker
   ↓
STEP 3B
Pull OWASP Dependency-Check image
   ↓
Verify image
   ↓
STEP 3C
Run OWASP scan
   ↓
Check report
```

### 3A. Server Preparation, Swap Space & Docker Installation

```bash
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y git curl wget unzip jq ca-certificates gnupg apt-transport-https net-tools iproute2

# 2. Create 4GB Swap Space (prevents OOM crash during React Webpack / SonarQube / Docker builds)
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 3. Verify Swap & RAM
free -h
```

```bash
sudo apt-get update && sudo apt-get upgrade -y

sudo apt-get install -y git curl wget unzip jq ca-certificates gnupg apt-transport-https net-tools iproute2

sudo apt-get remove -y docker.io docker-compose docker-compose-v2 docker-doc docker-buildx podman-docker containerd runc

sudo install -m 0755 -d /etc/apt/keyrings

sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc

sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

sudo apt-get update

sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

sudo systemctl enable --now docker

sudo systemctl status docker --no-pager
```

#### Allow your user to run Docker without `sudo`

```bash
sudo usermod -aG docker $USER

newgrp docker

docker version
```

---

### 3B. Pull OWASP Dependency-Check Image & Prepare Directories

```bash
docker pull owasp/dependency-check:latest

docker images

sudo mkdir -p /opt/owasp-dependency-check/data

sudo mkdir -p /opt/owasp-dependency-check/reports

sudo chown -R $USER:$USER /opt/owasp-dependency-check
```

```text
Ubuntu EC2
│
├── /opt/owasp-dependency-check/
│   │
│   ├── data/
│   │     └── OWASP vulnerability database
│   │
│   └── reports/
│         └── OWASP scan reports
│
└── Docker
      │
      └── owasp/dependency-check
```

---

### 3C. Configure NVD API Key & Run OWASP Scan

OWASP Dependency-Check uses the National Vulnerability Database to obtain vulnerability information.

You should obtain an NVD API key before doing the full scan because it makes database updates substantially more practical.

- Request an NVD API Key: `https://nvd.nist.gov/developers/request-an-api-key`

> **Note:** Do not paste your API key into public chats.

```bash
export NVD_API_KEY='F4B8E2A3-0DF1-4A62-99C5-5C509ADF658E'

cd /root/devops-prd-project/projects/boutique-microservices

if [ -n "$NVD_API_KEY" ]; then
    echo "NVD API key is SET"
else
    echo "NVD API key is NOT SET"
fi
```

```bash
sudo mkdir -p /opt/owasp-dependency-check/data/cache
sudo mkdir -p /opt/owasp-dependency-check/reports

sudo chown -R 1000:1000 /opt/owasp-dependency-check

ls -ld /opt/owasp-dependency-check/data
ls -ld /opt/owasp-dependency-check/data/cache
ls -ld /opt/owasp-dependency-check/reports
```

Remove any old containers and verify `owasp/dependency-check:13.0.0` sees the right `/src` directory:

```bash
docker rm -f owasp-boutique-scan

docker ps -a

docker pull owasp/dependency-check:13.0.0

# Check the container is scanning in the right directory
docker run --rm \
  -v "$(pwd):/src:ro" \
  --entrypoint /bin/sh \
  owasp/dependency-check:13.0.0 \
  -c 'ls -la /src'
```

Run the OWASP Dependency-Check scan:

```bash
docker run -d \
  --name owasp-boutique-scan \
  --user 1000:1000 \
  -v "$(pwd):/src:ro" \
  -v "/opt/owasp-dependency-check/data:/usr/share/dependency-check/data" \
  -v "/opt/owasp-dependency-check/reports:/report" \
  owasp/dependency-check:13.0.0 \
  --scan /src \
  --format ALL \
  --project "boutique-microservices" \
  --out /report \
  --nvdApiKey "$NVD_API_KEY"
```

Monitor progress and verify exit code (`0` = successful completion, non-zero = scan failed):

```bash
docker ps

docker logs -f owasp-boutique-scan
docker logs --tail 100 owasp-boutique-scan

# If you see CPU/memory activity, the process is alive
docker stats --no-stream owasp-boutique-scan
```

```text
When Dependency-Check starts, it needs vulnerability data.
It contacts the NVD API and updates its local database/cache.
You know exactly what dependency manifests exist before scanning.

OWASP container
      |
      | NVD API
      ↓
Vulnerability information
      |
      ↓
Local OWASP database
      |
      ↓
Scan your dependencies
```

OWASP checks these manifest files:
- `backend/package.json`
- `backend/services/auth/package.json`
- `backend/services/gateway/package.json`
- `backend/services/orders/package.json`
- `backend/services/order-service/package.json`
- `backend/services/product-service/package.json`
- `backend/services/user-service/package.json`
- `frontend/package.json`

```text
Dependency
    ↓
Version
    ↓
CPE / vulnerability matching
    ↓
CVE
    ↓
Severity
```

```bash
docker inspect -f '{{.State.ExitCode}}' owasp-boutique-scan
# 0 -> means successful completion
# A non-zero value -> means the scan failed
```

---

### View OWASP HTML Report (`nginx:alpine` on Port `8888`)

```bash
cp /opt/owasp-dependency-check/reports/dependency-check-report.html \
   /opt/owasp-dependency-check/reports/index.html

# If an existing container exists: docker rm -f owasp-report-ui
docker ps -a | grep owasp-report-ui
```

#### Option A — Localhost Binding + SSH Tunnel (without opening port `8888` publicly)

```bash
docker run -d \
  --name owasp-report-ui \
  -p 127.0.0.1:8888:80 \
  -v /opt/owasp-dependency-check/reports:/usr/share/nginx/html:ro \
  nginx:alpine

# Inspect files inside container
docker exec owasp-report-ui ls -lah /usr/share/nginx/html
```

This does not run another OWASP scan — it only serves `/opt/owasp-dependency-check/reports` via Nginx:

```text
Nginx
  ↓
serve files from
  ↓
/opt/owasp-dependency-check/reports
```

```bash
curl -I http://127.0.0.1:8888/
```

Create an SSH tunnel from your local machine to view the report:

```bash
ssh -i "YOUR-KEY.pem" -L 8888:127.0.0.1:8888 ubuntu@YOUR_EC2_PUBLIC_IP
```

#### Option B — Public Port (`0.0.0.0:8888`) via EC2 Security Group

```bash
docker run -d \
  --name owasp-report-ui \
  -p 8888:80 \
  -v /opt/owasp-dependency-check/reports:/usr/share/nginx/html:ro \
  nginx:alpine
```

- Open inbound `0.0.0.0/0` on port `8888` in EC2 Security Group.
- Access in browser: `http://54.83.118.130:8888/` (view HTML page and click **Summary** of all dependencies -> **show more**).

---

## STEP 4 — Unit Testing

```bash
cd /root/devops-prd-project/projects/boutique-microservices/backend

find services -type f -name "*.test.mjs" | sort

node --test services/*/tests/*.test.mjs
```

---

## STEP 5 — Code Quality & SAST

```text
    |
    +-- TypeScript type checking
    +-- JavaScript syntax checking
    +-- SonarQube analysis
```

SonarQube inspects the source code for:
- Bugs
- Code Smells
- Security Issues
- Vulnerabilities
- Duplicated Code
- Maintainability
- Reliability

### 5A. Start SonarQube Server

```bash
sudo mkdir -p /opt/sonarqube/{data,logs,extensions}

sudo chown -R 1000:1000 /opt/SonarQube

docker pull sonarqube:community

docker run -d \
  --name sonarqube \
  --restart unless-stopped \
  --stop-timeout 3600 \
  -p 9000:9000 \
  -v /opt/sonarqube/data:/opt/sonarqube/data \
  -v /opt/sonarqube/logs:/opt/sonarqube/logs \
  -v /opt/sonarqube/extensions:/opt/sonarqube/extensions \
  sonarqube:community
```

### 5B. Login, Project Creation & Token Setup

- URL: `http://54.83.118.130:9000`
- Default Username: `admin`
- Default Password: `admin`
- Set new password: `Admin@12345`

#### Create SonarQube Project
- Bottom-right: **Create a local project**
- Project display name: `boutique-microservices`

#### Create SonarQube Token

```text
Top-right Avatar
    ↓
My Account
    ↓
Security
```

- Name: `devops-ci-token`
- Type: `Global Analysis Token`
- Generated token: `sqa_2bfc87d87979ddbe19c598a379f0f2c3b555c529`

### Disk Space & Docker Cleanup Utilities

```bash
df -h /
docker system df        # shows how much disk space is used by docker
docker system df -v

docker builder prune -f # clear build cache memory

docker stats

sudo du -xhd1 / 2>/dev/null | sort -h    # shows which root directory uses more disk space

sudo du -xhd1 /opt 2>/dev/null | sort -h # inspect inside /opt if needed
```

---

### 5C. Generate Frontend & Backend LCOV Coverage Reports

SonarQube will analyze `backend/` and `frontend/`, while ignoring `node_modules/`, `dist/`, `build/`, and `coverage/`.

```text
Code coverage = how much of your application code was actually executed by your automated tests.

Frontend code
   ↓
Run tests
   ↓
Generate coverage/lcov.info
   ↓
SonarQube reads lcov.info
   ↓
Coverage becomes actual %
```

#### 1. Frontend LCOV

```bash
rm -rf /tmp/frontend-test

cp -r ~/devops-prd-project/projects/boutique-microservices/frontend /tmp/frontend-test

cd /tmp/frontend-test

mkdir -p ~/devops-prd-project/projects/boutique-microservices/frontend/coverage

npm install --legacy-peer-deps --no-audit

CI=true npx react-scripts test \
  --coverage \
  --watchAll=false \
  --coverageReporters=lcov \
  --coverageReporters=text

cp /tmp/frontend-test/coverage/lcov.info ~/devops-prd-project/projects/boutique-microservices/frontend/coverage/lcov.info
```

The command runs the frontend tests and creates `frontend-test/coverage/lcov.info` copied to `frontend/coverage/lcov.info`.

#### 2. Backend LCOV (TypeScript Services + Legacy JavaScript Services)

Uses `backend/run-app-coverage.mjs`:

```bash
cd /root/devops-prd-project

mkdir -p ~/devops-prd-project/projects/boutique-microservices/backend/coverage

for SVC in auth gateway orders product-service user-service; do
  echo "=== Coverage: $SVC ==="
  (cd "projects/boutique-microservices/backend/services/$SVC" && npm install --no-audit >/dev/null && npm run build) || exit 1
  LCOV_TMP=$(mktemp)
  NODE_ENV=test APP_ENTRY="projects/boutique-microservices/backend/services/$SVC/dist/index.js" \
    node --enable-source-maps --test --experimental-test-coverage \
    --test-reporter=lcov --test-reporter-destination="$LCOV_TMP" \
    projects/boutique-microservices/backend/run-app-coverage.mjs
  sed -e 's|\\|/|g' \
      -e "s|^SF:.*/services/${SVC}/src/|SF:backend/services/${SVC}/src/|g" \
      -e "s|^SF:src/|SF:backend/services/${SVC}/src/|g" \
      "$LCOV_TMP" >> projects/boutique-microservices/backend/coverage/lcov.info
  rm -f "$LCOV_TMP"
done
```

Generate coverage for the legacy JavaScript services:

```bash
for LEGACY_JS in product-service/src/server.js product-service/src/server-fixed.js user-service/src/server.js; do
  echo "=== Coverage: $LEGACY_JS ==="
  LCOV_TMP=$(mktemp)
  NODE_ENV=test APP_ENTRY="projects/boutique-microservices/backend/services/$LEGACY_JS" \
    node --test --experimental-test-coverage \
    --test-reporter=lcov --test-reporter-destination="$LCOV_TMP" \
    projects/boutique-microservices/backend/run-app-coverage.mjs
  sed -e 's|\\|/|g' \
      -e "s|^SF:.*/services/${LEGACY_JS}$|SF:backend/services/${LEGACY_JS}|g" \
      "$LCOV_TMP" >> projects/boutique-microservices/backend/coverage/lcov.info
  rm -f "$LCOV_TMP"
done
```

---

### 5D. Run SonarQube Scanner & Review Results

```bash
curl -s http://127.0.0.1:9000/api/system/status

export SONAR_TOKEN='sqa_2bfc87d87979ddbe19c598a379f0f2c3b555c529'

if [ -n "$SONAR_TOKEN" ]; then
    echo "SONAR_TOKEN is set"
else
    echo "SONAR_TOKEN is NOT set"
fi

cd ~/devops-prd-project/projects/boutique-microservices

docker run --rm \
  --network host \
  -e SONAR_HOST_URL="http://127.0.0.1:9000" \
  -e SONAR_TOKEN="$SONAR_TOKEN" \
  -v "$(pwd):/usr/src" \
  sonarsource/sonar-scanner-cli:latest
```

```text
Frontend tests
      ↓
frontend/coverage/lcov.info
      ↓
Backend tests
      ↓
backend/coverage/lcov.info
      ↓
SonarScanner
      ↓
SonarQube
      ↓
Web UI
```

Open SonarQube Dashboard:
- `http://54.83.118.130:9000/project/overview?id=boutique-microservices` — check **Overview** and **Issues**.

```text
Docker SonarScanner
       |
       | reads
       ↓
boutique-microservices/
       |
       +── backend/
       |     +── auth
       |     +── gateway
       |     +── orders
       |     +── order-service
       |     +── product-service
       |     └── user-service
       |
       └── frontend/
             |
             React / JavaScript / TypeScript
```

SonarQube inspects: JavaScript, TypeScript, source structure, code smells, bugs, security vulnerabilities, security hotspots, and duplicated code.

#### Recommended Remediation Workflow

```text
PHASE 1: Security        ──▶ High ──▶ Medium ──▶ Low   (Dockerfile COPY, CORS, headers, CVEs)
PHASE 2: Reliability     ──▶ High ──▶ Medium ──▶ Low   (Unhandled promises, NaN/parseInt bugs)
PHASE 3: Maintainability ──▶ Code smells ──▶ Duplication ──▶ Complexity
PHASE 4: Testing         ──▶ Coverage %
PHASE 5: Re-run SonarQube
```

---

## STEP 6 — Application Build

Prove that the application can be built successfully before creating Docker images:

```bash
cd ~/devops-prd-project/projects/boutique-microservices

GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m'

echo "========================================"
echo "       APPLICATION BUILD STARTED"
echo "========================================"

# Backend
for SVC in auth gateway orders product-service user-service
do
    echo ""
    echo "Building backend: $SVC"

    cd "backend/services/$SVC" || exit 1

    if npm install --no-audit --legacy-peer-deps >/dev/null 2>&1 && npm run build >/dev/null 2>&1
    then
        echo -e "${GREEN}SUCCESS: $SVC build completed${NC}"
        echo -e "${GREEN}Build folder: backend/services/$SVC/dist${NC}"
    else
        echo -e "${RED}FAILED: $SVC build failed${NC}"
        exit 1
    fi

    cd ../../..
done

# Frontend
echo ""
echo "Building frontend"

cd frontend || exit 1

if npm install --legacy-peer-deps --no-audit >/dev/null 2>&1 && npm run build >/dev/null 2>&1
then
    echo -e "${GREEN}SUCCESS: frontend build completed${NC}"
    echo -e "${GREEN}Build folder: frontend/build${NC}"
else
    echo -e "${RED}FAILED: frontend build failed${NC}"
    exit 1
fi

cd ..

echo ""
echo "========================================"
echo -e "${GREEN}APPLICATION BUILD: SUCCESS${NC}"
echo "========================================"
```

---

## STEP 7 — Docker Image Build

```bash
cd ~/devops-prd-project/projects/boutique-microservices

docker compose build   # Uses Docker BuildKit and existing docker-compose.yml

docker compose up -d

docker compose ps

docker compose logs --tail=50

docker compose logs --tail=50 auth

docker stats           # live container metrics
docker stats --no-stream # point-in-time snapshot

docker compose down

docker compose down -v        # removes all containers along with volumes
docker compose down --rmi all # removes all images built by compose
```

---

## STEP 8 — Trivy Docker Image Security Scan

```bash
cd ~/devops-prd-project/projects/boutique-microservices

mkdir -p trivy-reports

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

# ============================================================
# TRIVY SCAN START
# ============================================================

START_TIME=$(date '+%Y-%m-%d %H:%M:%S')
SCAN_TIMESTAMP=$(date '+%Y-%m-%d_%H-%M-%S')

REPORT_DIR="trivy-reports/trivy-scan-${SCAN_TIMESTAMP}"

mkdir -p "$REPORT_DIR"

SUMMARY_FILE="$REPORT_DIR/trivy-summary.txt"

FAILED=0

{
    echo "============================================================"
    echo "                 TRIVY SECURITY SCAN REPORT"
    echo "============================================================"
    echo ""
    echo "Scan Started : $START_TIME"
    echo "Project      : boutique-microservices"
    echo "Report       : $REPORT_DIR"
    echo ""
    echo "============================================================"
    echo ""
} > "$SUMMARY_FILE"


echo ""
echo "============================================================"
echo "              TRIVY SECURITY SCAN"
echo "============================================================"
echo ""
echo "Scan Started : $START_TIME"
echo "Report Dir   : $REPORT_DIR"
echo ""


for IMAGE in \
  boutique-microservices-auth:latest \
  boutique-microservices-gateway:latest \
  boutique-microservices-orders:latest \
  boutique-microservices-order-service:latest \
  boutique-microservices-product-service:latest \
  boutique-microservices-user-service:latest \
  boutique-microservices-frontend:latest
do

    NAME="${IMAGE%%:*}"

    echo "------------------------------------------------------------"
    echo "IMAGE: $NAME"
    echo "------------------------------------------------------------"

    IMAGE_START=$(date '+%Y-%m-%d %H:%M:%S')

    JSON_FILE="$REPORT_DIR/${NAME}.json"
    TXT_FILE="$REPORT_DIR/${NAME}.txt"

    # --------------------------------------------------------
    # Run Trivy and save COMPLETE JSON report
    # --------------------------------------------------------

    docker run --rm \
      -v /var/run/docker.sock:/var/run/docker.sock \
      -v /opt/trivy-cache:/root/.cache/trivy \
      -v "$(pwd)/${REPORT_DIR}:/reports" \
      aquasec/trivy:latest \
      image \
      --scanners vuln \
      --format json \
      --output "/reports/${NAME}.json" \
      "$IMAGE" >/dev/null 2>&1


    if [ $? -ne 0 ]; then

        echo -e "${RED}TRIVY SCAN ERROR ❌${NC}"

        {
            echo "IMAGE: $IMAGE"
            echo "SCAN START: $IMAGE_START"
            echo "STATUS: SCAN ERROR"
        } > "$TXT_FILE"

        FAILED=1
        continue
    fi


    # --------------------------------------------------------
    # Count vulnerabilities
    # --------------------------------------------------------

    CRITICAL=$(jq '[.Results[]?.Vulnerabilities[]? | select(.Severity=="CRITICAL")] | length' "$JSON_FILE")
    HIGH=$(jq '[.Results[]?.Vulnerabilities[]? | select(.Severity=="HIGH")] | length' "$JSON_FILE")
    MEDIUM=$(jq '[.Results[]?.Vulnerabilities[]? | select(.Severity=="MEDIUM")] | length' "$JSON_FILE")
    LOW=$(jq '[.Results[]?.Vulnerabilities[]? | select(.Severity=="LOW")] | length' "$JSON_FILE")


    IMAGE_END=$(date '+%Y-%m-%d %H:%M:%S')


    # --------------------------------------------------------
    # Determine status
    # --------------------------------------------------------

    if [ "$CRITICAL" -gt 0 ] || [ "$HIGH" -gt 0 ]; then
        STATUS="FAILED"
        STATUS_SYMBOL="❌"
        STATUS_COLOR="$RED"
        FAILED=1
    else
        STATUS="PASSED"
        STATUS_SYMBOL="✅"
        STATUS_COLOR="$GREEN"
    fi


    # --------------------------------------------------------
    # Create readable report
    # --------------------------------------------------------

    {
        echo "============================================================"
        echo "                 TRIVY IMAGE REPORT"
        echo "============================================================"
        echo ""
        echo "Image        : $IMAGE"
        echo "Scan Started : $IMAGE_START"
        echo "Scan Finished: $IMAGE_END"
        echo ""
        echo "------------------------------------------------------------"
        echo "VULNERABILITY SUMMARY"
        echo "------------------------------------------------------------"
        echo ""
        echo "CRITICAL     : $CRITICAL"
        echo "HIGH         : $HIGH"
        echo "MEDIUM       : $MEDIUM"
        echo "LOW          : $LOW"
        echo ""
        echo "------------------------------------------------------------"
        echo "PIPELINE STATUS"
        echo "------------------------------------------------------------"
        echo ""
        echo "STATUS       : $STATUS $STATUS_SYMBOL"
        echo ""
        echo "============================================================"
        echo "HIGH / CRITICAL DETAILS"
        echo "============================================================"
        echo ""

        jq -r '
        .Results[]?.Vulnerabilities[]?
        | select(.Severity=="CRITICAL" or .Severity=="HIGH")
        | "Severity : \(.Severity)\nCVE      : \(.VulnerabilityID)\nPackage  : \(.PkgName)\nInstalled: \(.InstalledVersion)\nFixed    : \(.FixedVersion // "Not available")\nTitle    : \(.Title // "N/A")\n------------------------------------------------------------"
        ' "$JSON_FILE"

    } > "$TXT_FILE"


    # --------------------------------------------------------
    # Display simple result on terminal
    # --------------------------------------------------------

    echo ""
    echo "CRITICAL : $CRITICAL"
    echo "HIGH     : $HIGH"
    echo "MEDIUM   : $MEDIUM"
    echo "LOW      : $LOW"
    echo ""

    if [ "$STATUS" = "FAILED" ]; then
        echo -e "${RED}STATUS: FAILED ❌${NC}"
        echo "Reason: HIGH or CRITICAL vulnerabilities found"
    else
        echo -e "${GREEN}STATUS: PASSED ✅${NC}"
    fi

    echo ""

    # --------------------------------------------------------
    # Add result to overall summary
    # --------------------------------------------------------

    {
        echo "IMAGE: $IMAGE"
        echo "Scan Started : $IMAGE_START"
        echo "Scan Finished: $IMAGE_END"
        echo ""
        echo "CRITICAL : $CRITICAL"
        echo "HIGH     : $HIGH"
        echo "MEDIUM   : $MEDIUM"
        echo "LOW      : $LOW"
        echo ""
        echo "STATUS   : $STATUS $STATUS_SYMBOL"
        echo ""
        echo "------------------------------------------------------------"
        echo ""
    } >> "$SUMMARY_FILE"

done


# ============================================================
# FINAL RESULT
# ============================================================

END_TIME=$(date '+%Y-%m-%d %H:%M:%S')

{
    echo "============================================================"
    echo "FINAL SCAN RESULT"
    echo "============================================================"
    echo ""
    echo "Scan Started : $START_TIME"
    echo "Scan Finished: $END_TIME"
    echo ""
    
    if [ "$FAILED" -eq 0 ]; then
        echo "FINAL STATUS : PASSED ✅"
    else
        echo "FINAL STATUS : FAILED ❌"
    fi

    echo ""
    echo "Reports Location:"
    echo "$REPORT_DIR"
    echo ""
    echo "============================================================"
} >> "$SUMMARY_FILE"


echo ""
echo "============================================================"

if [ "$FAILED" -eq 0 ]; then
    echo -e "${GREEN}TRIVY SCAN: ALL IMAGES PASSED ✅${NC}"
else
    echo -e "${RED}TRIVY SCAN: VULNERABILITIES FOUND ❌${NC}"
fi

echo "============================================================"
echo ""
echo "Complete reports:"
echo "$REPORT_DIR"
echo ""
echo "Summary:"
echo "$SUMMARY_FILE"
echo ""

exit "$FAILED"
```

---

## STEP 9 & STEP 10 — AWS Authentication & Push Docker Images to Amazon ECR

### 9A. Install AWS CLI v2

```bash
apt update
apt install -y curl unzip

curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"

unzip -u awscliv2.zip

./aws/install

aws --version

# Clean the installer files
rm -rf aws awscliv2.zip
```

### 9B. Create IAM User & Access Key

1. **Create IAM User**: `IAM → Users → Create user`
   - User name: `devops-ecr-user`
   - Attach permission policy: `AmazonEC2ContainerRegistryPowerUser`
2. **Create Access Key**:

```text
IAM
  ↓
Users
  ↓
devops-ecr-user
  ↓
Security credentials
  ↓
Access keys
  ↓
Create access key
```

   - Select option: **Command Line Interface (CLI)**
   - Save **Access key ID** and **Secret access key**.

### 9C. Configure & Verify AWS CLI on Ubuntu

```bash
aws sts get-caller-identity

aws configure
# AWS Access Key ID: <your-access-key-id>
# AWS Secret Access Key: <your-secret-access-key>
# Default region name: us-east-1
# Default output format: json

aws sts get-caller-identity    # Verify AWS Authentication

aws ecr describe-repositories  # Check ECR Access
```

### 10A. Create ECR Repositories

```bash
aws ecr create-repository --repository-name boutique-microservices-auth

aws ecr create-repository --repository-name boutique-microservices-gateway

aws ecr create-repository --repository-name boutique-microservices-orders

aws ecr create-repository --repository-name boutique-microservices-order-service

aws ecr create-repository --repository-name boutique-microservices-product-service

aws ecr create-repository --repository-name boutique-microservices-user-service

aws ecr create-repository --repository-name boutique-microservices-frontend

aws ecr describe-repositories \
  --query 'repositories[].repositoryName' \
  --output table

AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)

echo "$AWS_ACCOUNT_ID"

AWS_REGION=$(aws configure get region)

echo "$AWS_REGION"
```

### 10B. ECR Login & Push All 7 Images

```bash
aws ecr get-login-password --region "$AWS_REGION" | \
docker login \
--username AWS \
--password-stdin \
"$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"
```

```bash
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
AWS_REGION=$(aws configure get region)

ECR_REGISTRY="$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"

docker tag boutique-microservices-auth:latest \
"$ECR_REGISTRY/boutique-microservices-auth:latest"

docker tag boutique-microservices-gateway:latest \
"$ECR_REGISTRY/boutique-microservices-gateway:latest"

docker tag boutique-microservices-orders:latest \
"$ECR_REGISTRY/boutique-microservices-orders:latest"

docker tag boutique-microservices-order-service:latest \
"$ECR_REGISTRY/boutique-microservices-order-service:latest"

docker tag boutique-microservices-product-service:latest \
"$ECR_REGISTRY/boutique-microservices-product-service:latest"

docker tag boutique-microservices-user-service:latest \
"$ECR_REGISTRY/boutique-microservices-user-service:latest"

docker tag boutique-microservices-frontend:latest \
"$ECR_REGISTRY/boutique-microservices-frontend:latest"

docker push "$ECR_REGISTRY/boutique-microservices-auth:latest"

docker push "$ECR_REGISTRY/boutique-microservices-gateway:latest"

docker push "$ECR_REGISTRY/boutique-microservices-orders:latest"

docker push "$ECR_REGISTRY/boutique-microservices-order-service:latest"

docker push "$ECR_REGISTRY/boutique-microservices-product-service:latest"

docker push "$ECR_REGISTRY/boutique-microservices-user-service:latest"

docker push "$ECR_REGISTRY/boutique-microservices-frontend:latest"

aws ecr describe-repositories \
  --query 'repositories[].repositoryUri' \
  --output table
```
