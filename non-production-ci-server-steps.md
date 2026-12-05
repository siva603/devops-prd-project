# Non-Production CI Pipeline & Ubuntu Server Execution Guide

> **Target Audience**: DevOps Engineers setting up, triggering, and verifying the full **Non-Production CI Pipeline** both on **GitHub Actions** and manually step-by-step on an **Ubuntu EC2 Server**.  
> **Companion Workflow**: [`.github/workflows/non-production-ci.yml`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/.github/workflows/non-production-ci.yml)  
> **Production Workflow (on `main`)**: [`.github/workflows/ci.yml`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/.github/workflows/ci.yml)

---

## Table of Contents

1. [Pipeline Architecture & 10-Step Mapping](#1-pipeline-architecture--10-step-mapping)
2. [Part A: Ubuntu Server Prerequisites & Tool Installation (Pin-to-Pin)](#2-part-a-ubuntu-server-prerequisites--tool-installation-pin-to-pin)
   - [Step A1: System Update & 4GB Swap Memory (Prevents Build OOM)](#step-a1-system-update--4gb-swap-memory-prevents-build-oom)
   - [Step A2: Install & Configure Git + GitHub Login](#step-a2-install--configure-git--github-login)
   - [Step A3: Install Node.js 20 LTS & npm](#step-a3-install-nodejs-20-lts--npm)
   - [Step A4: Install Docker Engine, BuildKit & Docker Compose](#step-a4-install-docker-engine-buildkit--docker-compose)
   - [Step A5: Install Trivy CLI & jq](#step-a5-install-trivy-cli--jq)
   - [Step A6: Install & Configure AWS CLI v2](#step-a6-install--configure-aws-cli-v2)
   - [Step A7: (Optional) Install SonarQube Server on Ubuntu + Initial Login & Token Setup](#step-a7-optional-install-sonarqube-server-on-ubuntu--initial-login--token-setup)
3. [Part B: GitHub Actions Setup, Triggering & Checking Every Tool's Logs](#3-part-b-github-actions-setup-triggering--checking-every-tools-logs)
   - [Step B1: Required & Optional GitHub Secrets / Variables](#step-b1-required--optional-github-secrets--variables)
   - [Step B2: Push `non-production-ci.yml` & Trigger the Pipeline via Git](#step-b2-push-non-production-ciyml--trigger-the-pipeline-via-git)
   - [Step B3: Trigger Manually from GitHub UI (`workflow_dispatch`)](#step-b3-trigger-manually-from-github-ui-workflow_dispatch)
   - [Step B4: How to Check Logs, Summaries & Artifacts for Each Tool in GitHub](#step-b4-how-to-check-logs-summaries--artifacts-for-each-tool-in-github)
4. [Part C: Running Every CI Step Manually on Ubuntu Server](#4-part-c-running-every-ci-step-manually-on-ubuntu-server)
   - [Steps 1–2: Clone Repository & Switch to Non-Production Branch](#steps-12-clone-repository--switch-to-non-production-branch)
   - [Step 3: Dependency / SCA Scan (`npm audit` + `trivy fs`)](#step-3-dependency--sca-scan-npm-audit--trivy-fs)
   - [Step 4: Automated Unit Testing (`node --test`)](#step-4-automated-unit-testing-node---test)
   - [Step 5: Code Quality / SAST (`trivy config` + SonarQube CLI)](#step-5-code-quality--sast-trivy-config--sonarqube-cli)
   - [Step 6: Application Build (TypeScript Compile + React Bundle)](#step-6-application-build-typescript-compile--react-bundle)
   - [Step 7: Container Build (Docker + BuildKit)](#step-7-container-build-docker--buildkit)
   - [Step 8: Container Security Scan (Trivy Image Scan)](#step-8-container-security-scan-trivy-image-scan)
   - [Step 9: AWS IAM & ECR Registry Authentication](#step-9-aws-iam--ecr-registry-authentication)
   - [Step 10: Push Images to Amazon ECR & Verify](#step-10-push-images-to-amazon-ecr--verify)
5. [Part D: Troubleshooting & Cleanup Checklist](#5-part-d-troubleshooting--cleanup-checklist)

---

## 1. Pipeline Architecture & 10-Step Mapping

```text
Developer ──▶ Git push (develop/staging/feature/*) ──▶ GitHub ──▶ GitHub Actions (non-production-ci.yml)
                                                                       │
  ┌────────────────────────────────────────────────────────────────────┘
  ▼
[1. Dependency/SCA Scan] ──▶ [2. Unit Tests] ──▶ [3. Code Quality/SAST] ──▶ [4. Build Application]
                                                                                     │
  ┌──────────────────────────────────────────────────────────────────────────────────┘
  ▼
[5a. Docker BuildKit] ──▶ [5b. Trivy Image Scan] ──▶ [5c. AWS IAM Auth] ──▶ [5d. Push to Amazon ECR]
                                                                                     │
                                                                                     ▼
                                                                       [6. Consolidated Summary & Email]
```

### How Each Enterprise Step Maps to Boutique Microservices

| Step | Standard Enterprise Tool | What It Does (1 Line) | Implementation in This Repo (`non-production-ci.yml`) |
| :--- | :--- | :--- | :--- |
| **1. Source Code** | Git + GitHub | Developer commits and pushes application code to GitHub. | Push to `develop`, `staging`, `non-prod`, `feature/*`, or `fix/*` (`branches-ignore: [main]`). |
| **2. CI Trigger** | GitHub Actions | Automatically starts CI on push or Pull Request. | `on: push` (non-`main`), `pull_request` (`develop`/`staging`/`non-prod`), `workflow_dispatch`. |
| **3. Dependency / SCA Scan** | OWASP Dependency-Check / Snyk / Trivy | Scans third-party dependencies for known CVEs and leaked secrets. | `npm audit --omit=dev` per service + `trivy fs --scanners vuln,secret`. |
| **4. Unit Testing** | JUnit 5 / Node Test Runner | Executes automated unit tests to verify application logic. | `node --test services/*/tests/*.test.mjs` (**18 tests across 6 backend suites**). |
| **5. Code Quality / SAST** | SonarQube + Trivy Config | Analyzes source, Dockerfiles, K8s YAML & Terraform for bugs/smells/misconfigs. | `trivy config` (always runs) + `SonarSource/sonarqube-scan-action@v7` (runs if `SONAR_TOKEN` + `SONAR_HOST_URL` are set). |
| **6. Application Build** | Maven / Gradle / `tsc` + Vite/CRA | Compiles source code and produces runnable build artifacts. | `npm run build` (`tsc` → `dist/index.js`) for 5 TS services, `node --check` for `order-service`, `npm run build` (`build/index.html`) for React frontend. |
| **7. Container Build** | Docker / BuildKit | Packages compiled code and runtime dependencies into OCI images. | `DOCKER_BUILDKIT=1 docker build` across all 7 services (`auth`, `gateway`, `orders`, `order-service`, `product-service`, `user-service`, `frontend`). |
| **8. Container Security Scan** | Trivy | Scans container images for OS-package and library CVEs. | `aquasecurity/trivy-action` + [`.github/scripts/trivy-report.sh`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/.github/scripts/trivy-report.sh) + `TRIVY_EXIT_CODE` gate. |
| **9. Registry Authentication** | AWS IAM + AWS CLI | Authenticates CI runner/host securely with AWS ECR. | `aws-actions/configure-aws-credentials@v6` + `aws ecr get-login-password`. |
| **10. Image Push** | Amazon ECR | Stores scanned images in AWS Elastic Container Registry. | Pushes `<ACCOUNT_ID>.dkr.ecr.<REGION>.amazonaws.com/boutique-<service>:nonprod-<sha>` and `:nonprod-latest`. |

---

## 2. Part A: Ubuntu Server Prerequisites & Tool Installation (Pin-to-Pin)

Run these steps once on a fresh **Ubuntu 22.04 / 24.04 EC2 instance** (`ssh -i <key.pem> ubuntu@<EC2-PUBLIC-IP>`).

### Step A1: System Update & 4GB Swap Memory (Prevents Build OOM)

On 1–2 GB RAM Free Tier EC2 instances, React Webpack compilation or running SonarQube will crash without swap space.

```bash
# 1. Update apt package index
sudo apt-get update && sudo apt-get upgrade -y

# 2. Allocate 4GB swap file
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 3. Verify swap is active (must show 4.0Gi Swap)
free -h
```

---

### Step A2: Install & Configure Git + GitHub Login

```bash
# 1. Install Git
sudo apt-get install -y git curl unzip jq ca-certificates gnupg

# 2. Set your Git author identity
git config --global user.name "siva"
git config --global user.email "sivaprasad911380@gmail.com"
git config --global init.defaultBranch main

# 3. Enable credential caching so GitHub PAT login is saved after first push
git config --global credential.helper store

# 4. Verify Git config
git config --list
```

> **How to generate a GitHub Personal Access Token (PAT) for Git login**:
> 1. Open GitHub → **Profile Icon (top-right) → Settings → Developer settings → Personal access tokens → Tokens (classic)**.
> 2. Click **Generate new token (classic)**.
> 3. Name: `ubuntu-ec2-ci`, Expiration: `90 days`, Scopes: check **`repo`** and **`workflow`** *(important: `workflow` scope is required to push files inside `.github/workflows/`)*.
> 4. Copy the `ghp_...` token immediately. When `git push` asks for a password on Ubuntu, paste this token as the password.

---

### Step A3: Install Node.js 20 LTS & npm

```bash
# 1. Add NodeSource Node.js 20.x repository
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -

# 2. Install Node.js 20 and npm
sudo apt-get install -y nodejs

# 3. Verify versions (must be v20.x.x)
node -v
npm -v
```

---

### Step A4: Install Docker Engine, BuildKit & Docker Compose

```bash
# 1. Add Docker's official GPG key and repository
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# 2. Install Docker Engine, CLI, Buildx (BuildKit), and Compose plugin
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 3. Allow current user to run docker without sudo (skip if already root)
sudo usermod -aG docker "$USER"
newgrp docker

# 4. Enable Docker on boot & verify
sudo systemctl enable docker
sudo systemctl start docker
docker --version
docker buildx version
docker compose version
```

---

### Step A5: Install Trivy CLI & jq

```bash
# 1. Add Aqua Security Trivy apt repository
sudo apt-get install -y wget apt-transport-https gnupg
wget -qO - https://aquasecurity.github.io/trivy-repo/deb/public.key | gpg --dearmor | sudo tee /usr/share/keyrings/trivy.gpg > /dev/null
echo "deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main" | sudo tee /etc/apt/sources.list.d/trivy.list

# 2. Install Trivy
sudo apt-get update && sudo apt-get install -y trivy

# 3. Verify Trivy & jq
trivy --version
jq --version
```

---

### Step A6: Install & Configure AWS CLI v2

```bash
# 1. Download and install AWS CLI v2
curl -s "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "/tmp/awscliv2.zip"
unzip -q /tmp/awscliv2.zip -d /tmp
sudo /tmp/aws/install --update
rm -rf /tmp/aws /tmp/awscliv2.zip

# 2. Configure AWS credentials
aws configure
# Enter when prompted:
#   AWS Access Key ID     : <YOUR_AWS_ACCESS_KEY_ID>
#   AWS Secret Access Key : <YOUR_AWS_SECRET_ACCESS_KEY>
#   Default region name   : us-east-1
#   Default output format : json

# 3. Verify IAM identity (must return your Account ID and User ARN)
aws sts get-caller-identity
```

---

### Step A7: (Optional) Install SonarQube Server on Ubuntu + Initial Login & Token Setup

`non-production-ci.yml` already runs **Trivy Config/IaC SAST** without any external server. If you also want **SonarQube Code Quality / SAST** dashboards:

> **Option 1 (Easiest for Free Tier — Zero RAM on EC2)**: Use **SonarCloud** (`https://sonarcloud.io`), log in with GitHub, import `siva603/devops-prd-project`, and copy your `SONAR_TOKEN` + `SONAR_HOST_URL=https://sonarcloud.io`.  
> **Option 2 (Self-hosted SonarQube on Ubuntu EC2)**: Requires at least `t3.medium` / `m7i-flex.large` (4+ GB RAM + swap) and inbound port `9000` allowed in your EC2 Security Group.

#### 1. Start SonarQube Community Edition on Ubuntu
```bash
# Required kernel setting for Elasticsearch inside SonarQube
sudo sysctl -w vm.max_map_count=262144
echo "vm.max_map_count=262144" | sudo tee -a /etc/sysctl.conf

# Run SonarQube container (takes ~60-90 seconds to boot)
docker run -d --name sonarqube \
  -p 9000:9000 \
  -e SONAR_ES_BOOTSTRAP_CHECKS_DISABLE=true \
  sonarqube:lts-community

# Watch startup logs until you see "SonarQube is operational"
docker logs -f sonarqube
```

#### 2. Initial Login & Default Password
1. Open `http://<EC2-PUBLIC-IP>:9000` in your browser.
2. **Initial Default Credentials**:
   - **Username**: `admin`
   - **Password**: `admin`
3. SonarQube immediately forces you to **update the password** on first login. Enter `admin` as Old Password, set a strong new password, and save.

#### 3. Create Project & Generate `SONAR_TOKEN`
1. Click **Projects → Create Project → Manually**.
2. **Project display name**: `boutique-microservices`, **Project key**: `boutique-microservices` → click **Set Up**.
3. Choose **With GitHub Actions** (or **Locally**).
4. Generate a token:
   - Click **My Account (top-right avatar) → Security → Generate Tokens**.
   - Name: `github-actions-ci`, Type: **Global Analysis Token** (or Project Analysis Token), Expires in: `90 days` → **Generate**.
   - Copy the `squ_...` token immediately (shown only once).

> **Note**: GitHub Actions (cloud runners) can only reach a self-hosted SonarQube server if `http://<EC2-PUBLIC-IP>:9000` is publicly reachable on port `9000`. Otherwise, use **SonarCloud** (`https://sonarcloud.io`) for GitHub Actions and local Docker SonarQube for Ubuntu-only testing.

---

## 3. Part B: GitHub Actions Setup, Triggering & Checking Every Tool's Logs

### Step B1: Required & Optional GitHub Secrets / Variables

Go to **GitHub Repo (`siva603/devops-prd-project`) → Settings → Secrets and variables → Actions**:

#### Repository Secrets (**Secrets** tab)

| Secret Name | Required? | Value / Purpose |
| :--- | :--- | :--- |
| `AWS_ACCESS_KEY_ID` | Required for ECR push | IAM user Access Key with ECR push permissions |
| `AWS_SECRET_ACCESS_KEY` | Required for ECR push | IAM user Secret Key |
| `AWS_REGION` | Required for ECR push | `us-east-1` |
| `AWS_ACCOUNT_ID` | Required for ECR push | `011951224967` |
| `SMTP_HOST` | Optional (Email) | `smtp.gmail.com` |
| `SMTP_PORT` | Optional (Email) | `465` |
| `SMTP_USERNAME` | Optional (Email) | Your Gmail address |
| `SMTP_PASSWORD` | Optional (Email) | 16-character Gmail App Password |
| `MAIL_TO` | Optional (Email) | Recipient email(s) |
| `MAIL_FROM` | Optional (Email) | Sender email |
| `SONAR_TOKEN` | Optional (SonarQube) | Token from SonarCloud or SonarQube (`squ_...`) |
| `NVD_API_KEY` | Optional (OWASP) | Free API key from `nvd.nist.gov` to enable OWASP Dependency-Check |

#### Repository Variables (**Variables** tab)

| Variable Name | Default | Purpose |
| :--- | :--- | :--- |
| `TRIVY_EXIT_CODE` | `0` | `0` = report only; set `1` to block ECR push if HIGH/CRITICAL CVEs exist |
| `SONAR_HOST_URL` | *(unset)* | `https://sonarcloud.io` or `http://<EC2-PUBLIC-IP>:9000` (enables SonarQube job step) |
| `SONAR_PROJECT_KEY` | Repo name | e.g. `boutique-microservices` |

---

### Step B2: Push `non-production-ci.yml` & Trigger the Pipeline via Git

GitHub Actions only discovers a new workflow file once it exists on the default branch (`main`) or the branch you push to:

```bash
cd ~/devops-prd-project   # (or your local Windows project folder)

# 1. Stage and push non-production-ci.yml to main first
git add .github/workflows/non-production-ci.yml non-production-ci-server-steps.md
git commit -m "ci: add non-production CI workflow and server guide"
git push origin main
# Note: pushing to 'main' runs ci.yml, NOT non-production-ci.yml (because main is in branches-ignore)

# 2. Create and push a non-production branch to TRIGGER non-production-ci.yml
git checkout -b develop
git push -u origin develop
```

Any future commit pushed to `develop`, `staging`, `non-prod`, `feature/*`, or `fix/*` will automatically trigger **Non-Production CI Pipeline**:

```bash
# Example daily developer workflow on a feature branch:
git checkout -b feature/test-ci develop
# ... make a code change ...
git add .
git commit -m "feat: test non-production CI pipeline"
git push -u origin feature/test-ci
```

---

### Step B3: Trigger Manually from GitHub UI (`workflow_dispatch`)

1. Open **GitHub → Actions → Non-Production CI Pipeline**.
2. Click **Run workflow** (top-right dropdown).
3. Select branch (e.g. `develop` or `main`).
4. Leave **Push scanned non-production images to Amazon ECR** checked (`true`) or uncheck (`false`) for a dry-run scan only.
5. Click **Run workflow**.

---

### Step B4: How to Check Logs, Summaries & Artifacts for Each Tool in GitHub

Open **GitHub → Actions → Non-Production CI Pipeline → click the latest workflow run**:

| Where to Look in GitHub UI | Tool | What to Check & Verify |
| :--- | :--- | :--- |
| **Run Overview → Summary** (scroll down main run page) | All Tools Combined | Single-page markdown report containing npm audit tables, Trivy FS count, unit test pass/fail output, Trivy SAST misconfig count, SonarQube status, app build summary, and per-image Trivy counts. |
| **Job: `1. Dependency & SCA Scan`** | `npm audit` + Trivy FS | • Expand **Run npm Dependency Audit (SCA)** to check production npm vulnerabilities per service.<br>• Expand **Run Trivy SCA & Secret Scan** + **Summarize Trivy SCA Findings** to verify `Total findings: 0` (vulnerabilities & leaked secrets). |
| **Job: `2. Unit Tests`** | `node --test` | • Expand **Run Microservices Unit Tests** to verify `# tests 18`, `# pass 18`, `# fail 0` across all 6 backend suites (`auth`, `gateway`, `order-service`, `orders`, `product-service`, `user-service`). |
| **Job: `3. Code Quality & SAST`** | Trivy Config + SonarQube | • Expand **Summarize SAST Config Findings** to check Dockerfile / K8s YAML / Terraform misconfiguration count.<br>• If `SONAR_TOKEN` + `SONAR_HOST_URL` are set, expand **Run SonarQube SAST Scan** and click the SonarQube task URL to inspect Bugs, Vulnerabilities, Code Smells, and Quality Gate status in the SonarQube UI. |
| **Job: `4. Build Application`** | `tsc` + `react-scripts` | • Expand **Compile Backend Services** to confirm `dist/index.js` built cleanly for all 5 TS services and `node --check src/server.js` passed.<br>• Expand **Build Frontend React Bundle** to verify `build/index.html` compiled cleanly. |
| **Job: `5. Container Build, Scan & Push` (7 matrix tabs)** | BuildKit + Trivy + AWS ECR | • Expand **Build Docker Image (BuildKit)** for build layers.<br>• Expand **Show Trivy Findings in Log & Summary** → verify `Total findings: 0`.<br>• Expand **Trivy Security Gate** → check `Fixable HIGH/CRITICAL findings: 0`.<br>• Expand **Tag and Push Non-Prod Image to Amazon ECR** → verify `:nonprod-<sha>` and `:nonprod-latest` pushed to ECR. |
| **Job: `6. Pipeline Summary & Email Report`** | `trivy-report.sh` | • Expand **Build Summary and Send E-mail** to confirm email delivery (`E-mail sent to ...`). |
| **Run Overview → Artifacts (bottom of page)** | JSON Reports | • Download `trivy-fs`, `trivy-sast-config`, and `trivy-image-*` ZIPs to inspect raw JSON reports locally. |

---

## 4. Part C: Running Every CI Step Manually on Ubuntu Server

Follow these exact commands on your Ubuntu EC2 server to test every stage locally before or alongside GitHub Actions.

### Steps 1–2: Clone Repository & Switch to Non-Production Branch

```bash
cd ~
# Clone if not already cloned on this Ubuntu server:
git clone https://github.com/siva603/devops-prd-project.git
cd ~/devops-prd-project

# Fetch all branches and switch to develop (or create it from main)
git fetch origin
git checkout develop || git checkout -b develop
git pull origin develop
```

---

### Step 3: Dependency / SCA Scan (`npm audit` + `trivy fs`)

```bash
cd ~/devops-prd-project

# 1. Trivy Filesystem SCA (Vulnerabilities + Secrets)
trivy fs --scanners vuln,secret --severity CRITICAL,HIGH --ignore-unfixed \
  --format json --output /tmp/trivy-fs.json projects/boutique-microservices

# Print readable Trivy FS report
bash .github/scripts/trivy-report.sh detail /tmp/trivy-fs.json
echo "Total Trivy FS findings: $(bash .github/scripts/trivy-report.sh count /tmp/trivy-fs.json)"

# 2. npm Production Dependency Audit across all 7 services
for DIR in projects/boutique-microservices/backend/services/* projects/boutique-microservices/frontend; do
  echo "=== npm audit: $(basename "$DIR") ==="
  (
    cd "$DIR"
    npm install --package-lock-only --ignore-scripts --omit=dev --no-audit --legacy-peer-deps >/dev/null 2>&1 || true
    npm audit --omit=dev --audit-level=high || true
    rm -f package-lock.json
  )
done
```

* **What to check**: `Total Trivy FS findings: 0` and no critical/high runtime npm vulnerabilities.

---

### Step 4: Automated Unit Testing (`node --test`)

```bash
cd ~/devops-prd-project/projects/boutique-microservices/backend
node --test services/*/tests/*.test.mjs
```

* **Expected Output**:
```text
# tests 18
# suites 6
# pass 18
# fail 0
```

---

### Step 5: Code Quality / SAST (`trivy config` + SonarQube CLI)

```bash
cd ~/devops-prd-project

# 1. Trivy IaC / Dockerfile / Kubernetes Misconfiguration SAST scan
trivy config --severity CRITICAL,HIGH .

# Save JSON & inspect summary
trivy config --severity CRITICAL,HIGH --format json --output /tmp/trivy-sast-config.json .
jq -r '.Results[]? | .Target as $t | .Misconfigurations[]? | "[\(.Severity)] \(.ID) \(.Title) | \($t)"' /tmp/trivy-sast-config.json

# 2. (Optional) Run SonarQube SAST against local/remote SonarQube server
# Replace SONAR_HOST_URL and SONAR_TOKEN with values from Step A7:
docker run --rm \
  --network host \
  -e SONAR_HOST_URL="http://127.0.0.1:9000" \
  -e SONAR_TOKEN="<YOUR_SONAR_TOKEN>" \
  -v "$(pwd):/usr/src" \
  sonarsource/sonar-scanner-cli \
  -Dsonar.projectKey=boutique-microservices \
  -Dsonar.sources=projects/boutique-microservices
```

* **How to check SonarQube results**: Open `http://<EC2-PUBLIC-IP>:9000/dashboard?id=boutique-microservices` → inspect **Quality Gate (Passed/Failed)**, **Bugs**, **Vulnerabilities**, **Security Hotspots**, **Code Smells**, and **Duplications**.

---

### Step 6: Application Build (TypeScript Compile + React Bundle)

```bash
cd ~/devops-prd-project

# 1. Compile all 5 TypeScript backend microservices
for SVC in auth gateway orders product-service user-service; do
  echo "=== Building backend/$SVC ==="
  (cd "projects/boutique-microservices/backend/services/$SVC" && npm install --no-audit && npm run build)
  ls -lh "projects/boutique-microservices/backend/services/$SVC/dist/index.js"
done

# 2. Validate order-service JavaScript syntax
(cd projects/boutique-microservices/backend/services/order-service && npm install --omit=dev --no-audit && node --check src/server.js)

# 3. Build React frontend production bundle (isolated from parent workspaces)
(
  rm -rf /tmp/frontend-build
  cp -r projects/boutique-microservices/frontend /tmp/frontend-build
  cd /tmp/frontend-build
  CI=false GENERATE_SOURCEMAP=false DISABLE_ESLINT_PLUGIN=true TSC_COMPILE_ON_ERROR=true \
  NODE_OPTIONS="--max-old-space-size=2048" \
  npm install --legacy-peer-deps --no-audit
  npm run build
  ls -lh build/index.html
)
```

* **What to check**: `dist/index.js` exists in all 5 TypeScript services and `build/index.html` exists in `frontend/build/`.

---

### Step 7: Container Build (Docker + BuildKit)

```bash
cd ~/devops-prd-project
TAG="nonprod-$(git rev-parse --short HEAD)"

# Build all 6 backend images with BuildKit
for SVC in auth gateway orders order-service product-service user-service; do
  echo "=== Docker BuildKit: $SVC:$TAG ==="
  DOCKER_BUILDKIT=1 docker build -t "$SVC:$TAG" "projects/boutique-microservices/backend/services/$SVC"
done

# Build frontend image with BuildKit
echo "=== Docker BuildKit: frontend:$TAG ==="
DOCKER_BUILDKIT=1 docker build -t "frontend:$TAG" "projects/boutique-microservices/frontend"

# Verify all 7 images exist locally
docker images | grep "$TAG"
```

---

### Step 8: Container Security Scan (Trivy Image Scan)

```bash
cd ~/devops-prd-project
TAG="nonprod-$(git rev-parse --short HEAD)"

for SVC in auth gateway orders order-service product-service user-service frontend; do
  echo "=== Trivy Image Scan: $SVC:$TAG ==="
  trivy image --severity CRITICAL,HIGH --ignore-unfixed "$SVC:$TAG"
  trivy image --severity CRITICAL,HIGH --ignore-unfixed --format json --output "/tmp/trivy-image-${SVC}.json" "$SVC:$TAG"
  echo "Count for $SVC: $(bash .github/scripts/trivy-report.sh count "/tmp/trivy-image-${SVC}.json")"
done
```

* **Expected Output**: Every service reports `Total: 0 (HIGH: 0, CRITICAL: 0)` and count `0`.

---

### Step 9: AWS IAM & ECR Registry Authentication

```bash
# 1. Confirm AWS IAM identity
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION="us-east-1"
echo "Account: $ACCOUNT_ID | Region: $REGION"

# 2. Authenticate Docker daemon to Amazon ECR (token valid for 12 hours)
aws ecr get-login-password --region "$REGION" | \
  docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
# Expected output: Login Succeeded
```

---

### Step 10: Push Images to Amazon ECR & Verify

```bash
cd ~/devops-prd-project
TAG="nonprod-$(git rev-parse --short HEAD)"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION="us-east-1"

for SVC in auth gateway orders order-service product-service user-service frontend; do
  ECR_URI="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com/boutique-${SVC}"
  docker tag "${SVC}:${TAG}" "${ECR_URI}:${TAG}"
  docker tag "${SVC}:${TAG}" "${ECR_URI}:nonprod-latest"
  docker push "${ECR_URI}:${TAG}"
  docker push "${ECR_URI}:nonprod-latest"
done

# Verify pushed tags in Amazon ECR via CLI
for SVC in auth gateway orders order-service product-service user-service frontend; do
  echo "=== ECR tags for boutique-${SVC} ==="
  aws ecr describe-images \
    --repository-name "boutique-${SVC}" \
    --region "$REGION" \
    --query "imageDetails[*].imageTags" \
    --output text
done
```

* **AWS Console UI Check**: Open **AWS Console → Elastic Container Registry → Repositories → `boutique-*`** → confirm tags `nonprod-<sha>` and `nonprod-latest` are listed with **Scan status** clean.

---

## 5. Part D: Troubleshooting & Cleanup Checklist

| Symptom / Issue | Root Cause | Exact Fix |
| :--- | :--- | :--- |
| **`git push` rejected for `.github/workflows/*.yml`** | GitHub PAT lacks `workflow` scope. | Regenerate PAT with both `repo` and `workflow` checkboxes enabled. |
| **`permission denied` running `docker build`** | User not in `docker` group or session not refreshed. | Run `sudo usermod -aG docker "$USER" && newgrp docker`. |
| **React build killed (`Killed` / exit 137)** | EC2 ran out of RAM during Webpack bundling. | Verify 4GB swap is active with `free -h` (see Step A1). |
| **SonarQube container exits immediately (`max_map_count`)** | Host `vm.max_map_count` below `262144`. | Run `sudo sysctl -w vm.max_map_count=262144` and `docker start sonarqube`. |
| **`npm audit` fails with `ELOCKVERIFY` / missing lockfile** | Services do not commit `package-lock.json`. | Always run `npm install --package-lock-only --ignore-scripts --omit=dev` before `npm audit`. |
| **ECR `RepositoryNotFoundException`** | ECR repositories (`boutique-*`) not provisioned yet. | Run Terraform in `projects/Infrastructure` or create `boutique-<service>` repos in ECR. |

### Free Tier Resource Cleanup on Ubuntu (After Testing)

```bash
# Stop and remove local SonarQube container (frees ~1.5 GB RAM)
docker rm -f sonarqube 2>/dev/null || true

# Clean up temporary build artifacts & local Docker images
rm -f /tmp/trivy-*.json
docker system prune -af
```
