# Non-Production CI Pipeline & Live Ubuntu DevOps Runbook

> **Audience**: Real-world IT DevOps & Platform Engineering teams running a complete **Non-Production CI Pipeline** on **GitHub Actions** and verifying every tool step-by-step on a live **Ubuntu EC2 Server**.  
> **Non-Production Workflow**: [`.github/workflows/non-production-ci.yml`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/.github/workflows/non-production-ci.yml)  
> **Report & Email Script**: [`.github/scripts/nonprod-report.sh`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/.github/scripts/nonprod-report.sh)  
> **Production Workflow (`main`)**: [`.github/workflows/ci.yml`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/.github/workflows/ci.yml)

---

## Table of Contents

1. [Pipeline Architecture & 10-Step Production Mapping](#1-pipeline-architecture--10-step-production-mapping)
2. [Lessons Learned: Previous Mistakes Fixed in This Repo](#2-lessons-learned-previous-mistakes-fixed-in-this-repo)
3. [Part A: AWS EC2 Firewall, Port Binding & Ubuntu Tool Setup (Pin-to-Pin)](#3-part-a-aws-ec2-firewall-port-binding--ubuntu-tool-setup-pin-to-pin)
   - [Step A1: EC2 Security Group & Port Binding Reference](#step-a1-ec2-security-group--port-binding-reference)
   - [Step A2: Ubuntu OS Update, 4GB Swap & Socket Inspection Tools](#step-a2-ubuntu-os-update-4gb-swap--socket-inspection-tools)
   - [Step A3: Install Git & Configure GitHub Login (PAT Token)](#step-a3-install-git--configure-github-login-pat-token)
   - [Step A4: Install Node.js 20 LTS & npm](#step-a4-install-nodejs-20-lts--npm)
   - [Step A5: Install Docker Engine, BuildKit & Compose v2](#step-a5-install-docker-engine-buildkit--compose-v2)
   - [Step A6: Install Trivy CLI & jq](#step-a6-install-trivy-cli--jq)
   - [Step A7: Install OWASP Dependency-Check CLI & NVD API Key](#step-a7-install-owasp-dependency-check-cli--nvd-api-key)
   - [Step A8: Install & Configure SonarQube Server on Port 9000 + Initial Login](#step-a8-install--configure-sonarqube-server-on-port-9000--initial-login)
   - [Step A9: Install & Authenticate AWS CLI v2](#step-a9-install--authenticate-aws-cli-v2)
4. [Part B: GitHub Secrets, Git Flow & Checking Every Tool's Logs](#4-part-b-github-secrets-git-flow--checking-every-tools-logs)
   - [Step B1: GitHub Repository Secrets & Variables](#step-b1-github-repository-secrets--variables)
   - [Step B2: Real IT Team Git Flow (Push, Branch, PR & Trigger)](#step-b2-real-it-team-git-flow-push-branch-pr--trigger)
   - [Step B3: Manual Trigger (`workflow_dispatch`)](#step-b3-manual-trigger-workflow_dispatch)
   - [Step B4: How to Inspect Web UI Tables, Logs, Artifacts & Email](#step-b4-how-to-inspect-web-ui-tables-logs-artifacts--email)
5. [Part C: Live Ubuntu Execution — All 10 CI Steps + Smoke Test](#5-part-c-live-ubuntu-execution--all-10-ci-steps--smoke-test)
   - [Steps 1–2: Pull Branch & Verify Commit](#steps-12-pull-branch--verify-commit)
   - [Step 3: Dependency & SCA Scan (`npm audit` + `Trivy FS` + `OWASP Dependency-Check`)](#step-3-dependency--sca-scan-npm-audit--trivy-fs--owasp-dependency-check)
   - [Step 4: Automated Unit Testing (`node --test`)](#step-4-automated-unit-testing-node---test)
   - [Step 5: Code Quality & SAST (`tsc --noEmit` + `Trivy Config` + `SonarQube`)](#step-5-code-quality--sast-tsc---noemit--trivy-config--sonarqube)
   - [Step 6: Application Build (Isolated React & TypeScript Compile)](#step-6-application-build-isolated-react--typescript-compile)
   - [Step 7: Container Build (Docker BuildKit)](#step-7-container-build-docker-buildkit)
   - [Step 8: Container Security Scan (Trivy Image Scan)](#step-8-container-security-scan-trivy-image-scan)
   - [Step 9: AWS IAM & Amazon ECR Login](#step-9-aws-iam--amazon-ecr-login)
   - [Step 10: Push Images to Amazon ECR & Live Smoke Test on Ports 3000/3001](#step-10-push-images-to-amazon-ecr--live-smoke-test-on-ports-30003001)
6. [Part D: Troubleshooting Matrix & Free Tier Cleanup](#6-part-d-troubleshooting-matrix--free-tier-cleanup)

---

## 1. Pipeline Architecture & 10-Step Production Mapping

```text
Developer ──▶ Git Push (develop/staging/feature/*) ──▶ GitHub Actions (non-production-ci.yml)
                                                               │
  ┌────────────────────────────────────────────────────────────┘
  ▼
[1. Dependency & SCA] ──▶ [2. Unit Tests] ──▶ [3. Code Quality & SAST] ──▶ [4. Build Application]
 • npm audit (runtime)     • node --test       • tsc --noEmit               • tsc -> dist/index.js
 • Trivy FS (vuln+sec)     • 6 suites / 18     • node --check               • node --check
 • OWASP Dependency-Check    tests             • Trivy Config SAST          • React isolated build
                                               • SonarQube SAST
                                                               │
  ┌────────────────────────────────────────────────────────────┘
  ▼
[5a. Docker BuildKit] ──▶ [5b. Trivy Image Scan] ──▶ [5c. AWS IAM Auth] ──▶ [5d. Push to ECR]
                                                                                     │
                                                                                     ▼
                                                                     [6. Consolidated UI & Email]
```

| Step | Enterprise Tool | Purpose | Configured in `non-production-ci.yml` |
| :--- | :--- | :--- | :--- |
| **1. Source Code** | Git + GitHub | Developer commits and pushes feature/staging code. | Branches other than `main` (`develop`, `staging`, `non-prod`, `feature/*`, `fix/*`). |
| **2. CI Trigger** | GitHub Actions | Triggers pipeline automatically on push/PR. | `push` (`branches-ignore: [main]`), `pull_request` (`develop`/`staging`/`non-prod`), `workflow_dispatch`. |
| **3. Dependency / SCA** | `npm audit` + Trivy FS + OWASP Dependency-Check | Detects vulnerable 3rd-party dependencies and leaked secrets. | Runtime `npm audit --omit=dev` + `trivy fs` + `Dependency-Check_Action` (when `NVD_API_KEY` is set). |
| **4. Unit Testing** | Node Test Runner (`node --test`) | Runs isolated unit tests across all backend microservices. | 6 suites, 18 tests (`auth`, `gateway`, `order-service`, `orders`, `product-service`, `user-service`). |
| **5. Code Quality / SAST** | `tsc` + Trivy Config + SonarQube | Checks types, syntax, Dockerfile/K8s/TF misconfigs, bugs & code smells. | `tsc --noEmit` + `node --check` + `trivy config` + `SonarSource/sonarqube-scan-action@v7`. |
| **6. Application Build** | `tsc` + `react-scripts` | Compiles TypeScript services and builds React bundle. | Compiles 5 TS services + builds React in isolated `/tmp/frontend-build`. |
| **7. Container Build** | Docker + BuildKit | Packages minimal hardened Alpine runtime images. | `DOCKER_BUILDKIT=1` across all 7 images (non-root `nodejs` `1001` & `nginx` `101`). |
| **8. Container Scan** | Trivy | Scans built images for OS and library CVEs. | `aquasecurity/trivy-action` (`0` HIGH/CRITICAL) + `TRIVY_EXIT_CODE` gate. |
| **9. Registry Auth** | AWS IAM + AWS CLI | Authenticates CI runner to Amazon ECR securely. | `aws-actions/configure-aws-credentials@v6` + `aws ecr get-login-password`. |
| **10. Image Push** | Amazon ECR | Stores scanned `:nonprod-<sha>` & `:nonprod-latest` images. | Pushes to `boutique-<service>` repositories without modifying `main` GitOps manifests. |

---

## 2. Lessons Learned: Previous Mistakes Fixed in This Repo

Understanding **why** earlier runs failed prevents repeating these mistakes in real production teams:

1. **Bundled `npm` inside `node:20-alpine` caused 198 Trivy CVEs (`33` per backend image)**
   - **Fix**: All 6 backend Dockerfiles now run `apk update && apk upgrade --no-cache`, install runtime packages with `npm install --omit=dev`, and delete `/usr/local/lib/node_modules/npm`, `corepack`, `yarn`, and `/root/.npm` in the same `RUN` layer.
2. **Legacy `nginx:1.27-alpine` (`alpine 3.21.3`) caused 80 OS CVEs + `DS-0002` root user warning**
   - **Fix**: [`frontend/Dockerfile`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/projects/boutique-microservices/frontend/Dockerfile) uses `nginx:alpine-slim` with `apk upgrade --no-cache`, runs as non-root `USER nginx` (`101`) on port **`8080`** (matching [`nginx.conf`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/projects/boutique-microservices/frontend/nginx.conf), [`docker-compose.yml`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/projects/boutique-microservices/docker-compose.yml) `3000:8080`, and [`gitops/k8s/frontend/deployment.yml`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/gitops/k8s/frontend/deployment.yml)).
3. **Unused packages (`multer`, `sharp`) in `product-service` caused 13 extra CVEs**
   - **Fix**: Removed unused `multer`, `@types/multer`, and `sharp` from [`product-service/package.json`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/projects/boutique-microservices/backend/services/product-service/package.json).
4. **Temporary `package-lock.json` left on disk caused false `trivy-fs` findings**
   - **Fix**: `non-production-ci.yml` deletes temporary `package-lock.json` files right after `npm audit` and OWASP Dependency-Check, and moves build/test-only tools (`react-scripts`, `typescript`, `@testing-library/*`, `@types/*`) into `devDependencies` in [`frontend/package.json`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/projects/boutique-microservices/frontend/package.json).
5. **Monorepo workspace hoisting broke `Build Frontend React Bundle`**
   - **Fix**: `projects/boutique-microservices/package.json` defines `"workspaces"` (`backend` uses `typescript@^5.2.2`, `frontend` needs `typescript@^4.9.5`). Isolating the frontend build in `/tmp/frontend-build` prevents workspace hoisting conflicts.
6. **Kubernetes & Trivy Config SAST (`25` findings) + Deprecated Node 20 GitHub Actions (`11` warnings)**
   - **Fix**: Added `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, `/tmp` `emptyDir` mounts, and non-root contexts across `gitops/k8s/`, documented Free Tier lab exceptions in [`.trivyignore`](file:///c:/Users/U%20SIVA/Downloads/devops-ai-playbook-main/devops-ai-playbook-main/.trivyignore), and upgraded all GitHub Actions to Node 24 (`@v6`/`@v7`).

---

## 3. Part A: AWS EC2 Firewall, Port Binding & Ubuntu Tool Setup (Pin-to-Pin)

### Step A1: EC2 Security Group & Port Binding Reference

Before starting services on Ubuntu, configure your **AWS EC2 → Security Groups → Inbound rules** (restrict Source to **My IP** for security):

| Port | Protocol | Container / Process Port | Service | Browser / Access URL |
| :---: | :---: | :---: | :--- | :--- |
| **22** | TCP | `22` | SSH | `ssh -i <key.pem> ubuntu@<EC2-PUBLIC-IP>` |
| **9000** | TCP | `9000` (`0.0.0.0:9000->9000`) | **SonarQube Web UI** | `http://<EC2-PUBLIC-IP>:9000` |
| **8888** | TCP | `8888` (`127.0.0.1` or `0.0.0.0`) | **OWASP HTML Report Server** *(temp)* | `http://<EC2-PUBLIC-IP>:8888/dependency-check-report.html` |
| **3000** | TCP | `8080` (`0.0.0.0:3000->8080`) | **Boutique Frontend (Non-Root Nginx)** | `http://<EC2-PUBLIC-IP>:3000` |
| **3001** | TCP | `3001` (`0.0.0.0:3001->3001`) | **API Gateway** | `http://<EC2-PUBLIC-IP>:3001/health` |
| **3007** | TCP | `3000` (`0.0.0.0:3007->3000`) | **Grafana** *(local Compose)* | `http://<EC2-PUBLIC-IP>:3007` |
| **9090** | TCP | `9090` (`0.0.0.0:9090->9090`) | **Prometheus** *(local Compose)* | `http://<EC2-PUBLIC-IP>:9090` |

> **Best-Practice Alternative (Zero Extra Public Ports Needed)**:  
> Keep only **Port 22** open in your EC2 Security Group and tunnel SonarQube + Frontend + OWASP UIs securely over SSH from your laptop:
> ```bash
> ssh -i <your-key.pem> -L 9000:localhost:9000 -L 8888:localhost:8888 -L 3000:localhost:3000 -L 3001:localhost:3001 ubuntu@<EC2-PUBLIC-IP>
> ```
> Then open `http://localhost:9000`, `http://localhost:8888`, and `http://localhost:3000` directly in your local browser!

---

### Step A2: Ubuntu OS Update, 4GB Swap & Socket Inspection Tools

```bash
# 1. Update apt repositories and install core utilities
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

# 4. Check Ubuntu UFW firewall status (by default inactive on AWS EC2; Security Group controls traffic)
sudo ufw status
# If UFW is active and you want to allow ports 9000, 3000, 3001:
# sudo ufw allow 22,9000,3000,3001/tcp
```

---

### Step A3: Install Git & Configure GitHub Login (PAT Token)

```bash
# 1. Configure Git author identity
git config --global user.name "siva"
git config --global user.email "sivaprasad911380@gmail.com"
git config --global init.defaultBranch main

# 2. Save HTTPS credentials so you don't re-enter token on every push
git config --global credential.helper store

# 3. Verify
git config --list
```

**How to create your GitHub Personal Access Token (PAT):**
1. GitHub → **Profile (top-right) → Settings → Developer settings → Personal access tokens → Tokens (classic)**.
2. Click **Generate new token (classic)**.
3. Name: `ubuntu-devops-server`, Expiration: `90 days`.
4. Check scopes: **`repo`** AND **`workflow`** *(without `workflow`, GitHub rejects pushes to `.github/workflows/*.yml`)*.
5. Copy the `ghp_...` token and paste it when `git push` prompts for **Password**.

---

### Step A4: Install Node.js 20 LTS & npm

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Verify (must print v20.x.x and 10.x.x)
node -v
npm -v
```

---

### Step A5: Install Docker Engine, BuildKit & Compose v2

```bash
# 1. Add Docker GPG key and official apt repo
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# 2. Install Docker + Buildx (BuildKit) + Compose plugin
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 3. Add current user to docker group so sudo is not needed
sudo usermod -aG docker "$USER"
newgrp docker

# 4. Enable & verify
sudo systemctl enable --now docker
docker --version
docker buildx version
docker compose version
```

---

### Step A6: Install Trivy CLI & jq

```bash
wget -qO - https://aquasecurity.github.io/trivy-repo/deb/public.key | gpg --dearmor | sudo tee /usr/share/keyrings/trivy.gpg > /dev/null
echo "deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main" | sudo tee /etc/apt/sources.list.d/trivy.list
sudo apt-get update && sudo apt-get install -y trivy

# Verify
trivy --version
```

---

### Step A7: Install OWASP Dependency-Check CLI & NVD API Key

OWASP Dependency-Check requires **Java 17+** and a free **NVD API Key** (without `NVD_API_KEY`, NVD throttles or returns HTTP `403`).

#### 1. Request Your Free NVD API Key (2 Minutes)
1. Open `https://nvd.nist.gov/developers/request-an-api-key`.
2. Enter Organization (`DevOps-Lab`) and Email (`sivaprasad911380@gmail.com`).
3. Click the activation link in your email to receive your UUID API key (e.g. `a1b2c3d4-...`).

#### 2. Install Java 17 & OWASP Dependency-Check on Ubuntu
```bash
# 1. Install Java 17 headless runtime
sudo apt-get update && sudo apt-get install -y openjdk-17-jre-headless
java -version

# 2. Fetch latest OWASP Dependency-Check release tag and download
DC_VERSION=$(curl -s https://api.github.com/repos/jeremylong/DependencyCheck/releases/latest | jq -r .tag_name | sed 's/^v//')
echo "Installing OWASP Dependency-Check v${DC_VERSION}..."
wget -q "https://github.com/jeremylong/DependencyCheck/releases/download/v${DC_VERSION}/dependency-check-${DC_VERSION}-release.zip" -O /tmp/dc.zip

# 3. Extract to /opt and create global command symlink
sudo rm -rf /opt/dependency-check
sudo unzip -q /tmp/dc.zip -d /opt/
sudo ln -sf /opt/dependency-check/bin/dependency-check.sh /usr/local/bin/dependency-check
rm -f /tmp/dc.zip

# 4. Verify CLI works
dependency-check --version
```

---

### Step A8: Install & Configure SonarQube Server on Port 9000 + Initial Login

> **Hardware Note**: SonarQube Community Edition needs **~1.5–2 GB RAM**. Make sure your **4GB Swap (Step A2)** is active if running on a 2 GB EC2 instance (`t3.small` / `t3.medium` / `m7i-flex.large`).

#### 1. Set Kernel `vm.max_map_count` & Start SonarQube Container
```bash
# 1. Required by Elasticsearch inside SonarQube
sudo sysctl -w vm.max_map_count=262144
echo "vm.max_map_count=262144" | sudo tee -a /etc/sysctl.conf

# 2. Persist SonarQube data in Docker volumes & bind port 9000 to all interfaces (0.0.0.0)
docker volume create sonarqube_data
docker volume create sonarqube_logs
docker volume create sonarqube_extensions

docker run -d --name sonarqube \
  --restart unless-stopped \
  -p 0.0.0.0:9000:9000 \
  -e SONAR_ES_BOOTSTRAP_CHECKS_DISABLE=true \
  -v sonarqube_data:/opt/sonarqube/data \
  -v sonarqube_logs:/opt/sonarqube/logs \
  -v sonarqube_extensions:/opt/sonarqube/extensions \
  sonarqube:lts-community

# 3. Watch logs until "SonarQube is operational" appears (~60-90 seconds)
docker logs -f sonarqube
```

#### 2. Verify Port `9000` Binding & Health Status
```bash
# Confirm port 9000 is listening on 0.0.0.0:9000
sudo ss -tulpn | grep 9000

# Confirm SonarQube API reports status: UP
curl -s http://127.0.0.1:9000/api/system/status
# Expected: {"id":"...","version":"...","status":"UP"}
```

#### 3. Initial Browser Login, Password Reset & Token Creation
1. Open **`http://<EC2-PUBLIC-IP>:9000`** *(or `http://localhost:9000` if using SSH tunnel)*.
2. **Initial Default Login Credentials**:
   - **Username**: `admin`
   - **Password**: `admin`
3. On first sign-in, SonarQube forces a password change:
   - **Old Password**: `admin`
   - **New Password**: Set a strong password (save it in your password manager).
4. **Create Project**:
   - Click **Projects → Create Project → Manually**.
   - **Project display name**: `boutique-microservices`
   - **Project key**: `boutique-microservices`
   - Click **Next → Use the global setting → Create project**.
5. **Generate `SONAR_TOKEN`**:
   - Click **User Avatar (top-right) → My Account → Security**.
   - **Name**: `devops-ci-token`
   - **Type**: `Global Analysis Token` (or `Project Analysis Token` for `boutique-microservices`)
   - **Expires in**: `90 days` → Click **Generate**.
   - Copy the `squ_...` token immediately (shown only once).

> **GitHub Actions Cloud Access Note**: If you want GitHub Actions (`ubuntu-latest`) to push scans to your EC2 SonarQube, port `9000` must be reachable from GitHub (`http://<EC2-PUBLIC-IP>:9000`). Alternatively, sign in to **`https://sonarcloud.io`** with GitHub for free public-repo scanning without opening EC2 port `9000`.

---

### Step A9: Install & Authenticate AWS CLI v2

```bash
curl -s "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "/tmp/awscliv2.zip"
unzip -q /tmp/awscliv2.zip -d /tmp
sudo /tmp/aws/install --update
rm -rf /tmp/aws /tmp/awscliv2.zip

aws configure
# AWS Access Key ID     : <YOUR_KEY>
# AWS Secret Access Key : <YOUR_SECRET>
# Default region name   : us-east-1
# Default output format : json

# Verify IAM identity
aws sts get-caller-identity
```

---

## 4. Part B: GitHub Secrets, Git Flow & Checking Every Tool's Logs

### Step B1: GitHub Repository Secrets & Variables

Navigate to **GitHub (`siva603/devops-prd-project`) → Settings → Secrets and variables → Actions**:

#### Secrets Tab

| Secret Name | Required? | Value |
| :--- | :--- | :--- |
| `AWS_ACCESS_KEY_ID` | Required for ECR | IAM Access Key with ECR permissions |
| `AWS_SECRET_ACCESS_KEY` | Required for ECR | IAM Secret Key |
| `AWS_REGION` | Required for ECR | `us-east-1` |
| `AWS_ACCOUNT_ID` | Required for ECR | `011951224967` |
| `SMTP_HOST` | Email Report | `smtp.gmail.com` |
| `SMTP_PORT` | Email Report | `465` |
| `SMTP_USERNAME` | Email Report | Your Gmail address |
| `SMTP_PASSWORD` | Email Report | 16-char Gmail App Password |
| `MAIL_TO` | Email Report | Recipient email(s) |
| `MAIL_FROM` | Email Report | Sender address |
| `NVD_API_KEY` | Enables OWASP Job | Free NVD API key from Step A7 |
| `SONAR_TOKEN` | Enables SonarQube | `squ_...` token from Step A8 (or SonarCloud) |

#### Variables Tab

| Variable Name | Value | Purpose |
| :--- | :--- | :--- |
| `TRIVY_EXIT_CODE` | `0` *(or `1`)* | Set to `1` to block ECR push if any HIGH/CRITICAL CVE is found |
| `SONAR_HOST_URL` | `http://<EC2-PUBLIC-IP>:9000` or `https://sonarcloud.io` | Enables SonarQube scan in Job 3 |
| `SONAR_PROJECT_KEY` | `boutique-microservices` | Project key created in Step A8 |

---

### Step B2: Real IT Team Git Flow (Push, Branch, PR & Trigger)

In real IT DevOps teams, developers **never** push experimental code straight to `main`:

```bash
cd ~/devops-prd-project

# 1. Ensure workflow & guide updates are on main first (so GitHub registers them)
git add .github/ .trivyignore gitops/ projects/boutique-microservices/ non-production-ci-server-steps.md
git commit -m "ci: finalize non-production CI pipeline and hardened manifests"
git push origin main

# 2. Switch to (or create) the non-production integration branch 'develop'
git checkout -b develop || git checkout develop
git merge main
git push -u origin develop
# Pushing to 'develop' automatically triggers Non-Production CI Pipeline!

# 3. Daily Feature Branch Workflow (Developers create feature/* from develop)
git checkout -b feature/my-change develop
# ... edit code ...
git add .
git commit -m "feat: sample non-prod change"
git push -u origin feature/my-change
# Pushing feature/* triggers Non-Production CI Pipeline!
```

1. Open Pull Request **`feature/my-change → develop`** on GitHub → wait for all 6 CI checks (`✅`) to pass before merging.
2. When ready for production release, open Pull Request **`develop → main`** → triggers `ci.yml` validation, and merging to `main` pushes production commit-SHA tags and updates `gitops/k8s/` for ArgoCD!

---

### Step B3: Manual Trigger (`workflow_dispatch`)

1. Open **GitHub → Actions → Non-Production CI Pipeline**.
2. Click **Run workflow** → pick branch (`develop` or `main`).
3. Keep **Push scanned non-production images to Amazon ECR** checked (`true`) → click **Run workflow**.

---

### Step B4: How to Inspect Web UI Tables, Logs, Artifacts & Email

1. **Executive Dashboard (`6. Pipeline Summary & Email Report`)**:
   - Shows all 5 stage results (`✅ PASS` / `❌ FAIL`), full Security Scan Breakdown table (`trivy-fs`, `trivy-sast-config`, 7 images), and explicit email status (`✅ Email report sent successfully to ***`).
2. **Job 1 (`1. Dependency & SCA Scan`)**:
   - View runtime `npm audit` table (`0` findings across all 7 services), collapsible `devDependencies` audit, Trivy FS count, and OWASP vulnerable dependency count.
3. **Job 2 (`2. Unit Tests`)**:
   - View `6 suites, 18 tests, 18 passed, 0 failed` table + collapsible TAP log.
4. **Job 3 (`3. Code Quality & SAST`)**:
   - View `tsc --noEmit` / `node --check` table, Trivy Config SAST table (`0` HIGH/CRITICAL), and SonarQube dashboard link (Bugs, Vulnerabilities, Security Hotspots, Code Smells, Quality Gate).
5. **Job 4 (`4. Build Application`)**:
   - View compiled backend `dist/index.js` and isolated `/tmp/frontend-build/build/index.html` status table.
6. **Job 5 (`5. Container Build, Scan & Push`)**:
   - View BuildKit build logs, Trivy scan results (`0` findings), security gate check, and pushed ECR tags (`boutique-<service>:nonprod-<sha>` & `:nonprod-latest`) + image digest.
7. **Downloadable Artifacts (Bottom of Run Page)**:
   - `trivy-fs`, `trivy-sast-config`, `trivy-image-*` (7 JSONs), `nonprod-npm-audit`, and `owasp-dependency-check` (HTML + JSON report).

---

## 5. Part C: Live Ubuntu Execution — All 10 CI Steps + Smoke Test

Run these commands directly on your Ubuntu server to execute and verify the entire 10-step CI pipeline live.

### Steps 1–2: Pull Branch & Verify Commit

```bash
cd ~
git clone https://github.com/siva603/devops-prd-project.git 2>/dev/null || true
cd ~/devops-prd-project

git fetch origin
git checkout develop || git checkout -b develop
git pull origin develop
git log -n 3 --oneline
```

---

### Step 3: Dependency & SCA Scan (`npm audit` + `Trivy FS` + `OWASP Dependency-Check`)

```bash
cd ~/devops-prd-project

# 3A. Runtime npm audit (cleans temporary lockfiles immediately!)
for DIR in projects/boutique-microservices/backend/services/* projects/boutique-microservices/frontend; do
  echo "=== Runtime npm audit: $(basename "$DIR") ==="
  (
    cd "$DIR"
    npm install --package-lock-only --ignore-scripts --omit=dev --no-audit --legacy-peer-deps >/dev/null 2>&1 || true
    npm audit --omit=dev --audit-level=high || true
    rm -f package-lock.json
  )
done

# 3B. Trivy Filesystem SCA & Secret Scan
trivy fs --scanners vuln,secret --severity CRITICAL,HIGH --ignore-unfixed \
  --format json --output /tmp/trivy-fs.json projects/boutique-microservices
bash .github/scripts/trivy-report.sh detail /tmp/trivy-fs.json
echo "Total Trivy FS findings: $(bash .github/scripts/trivy-report.sh count /tmp/trivy-fs.json)"

# 3C. OWASP Dependency-Check (generates temp lockfiles for full tree scan, then cleans up)
for DIR in projects/boutique-microservices/backend/services/* projects/boutique-microservices/frontend; do
  (cd "$DIR" && npm install --package-lock-only --ignore-scripts --omit=dev --no-audit --legacy-peer-deps >/dev/null 2>&1 || true)
done

mkdir -p /tmp/owasp-reports
dependency-check \
  --project "boutique-microservices" \
  --scan projects/boutique-microservices \
  --nvdApiKey "<YOUR_NVD_API_KEY>" \
  --enableRetired \
  --format HTML --format JSON \
  --out /tmp/owasp-reports

# Remove temporary lockfiles so git working tree stays clean
find projects/boutique-microservices -maxdepth 4 -name "package-lock.json" -delete

# Inspect OWASP JSON findings count via jq
jq '[.dependencies[]? | select((.vulnerabilities | length) > 0)] | length' /tmp/owasp-reports/dependency-check-report.json
```

**How to view the OWASP HTML Report in your browser from Ubuntu:**
```bash
# Bind temporary read-only report server on port 8888
cd /tmp/owasp-reports && python3 -m http.server 8888 --bind 0.0.0.0 &
# Open http://<EC2-PUBLIC-IP>:8888/dependency-check-report.html (or via SSH tunnel http://localhost:8888/dependency-check-report.html)
# Stop server when done:
pkill -f "http.server 8888"
```

---

### Step 4: Automated Unit Testing (`node --test` + Jest Coverage)

```bash
# 4A. Backend unit tests (18 tests across 6 suites)
cd ~/devops-prd-project/projects/boutique-microservices/backend
node --test services/*/tests/*.test.mjs
# Expected: # tests 18, # suites 6, # pass 18, # fail 0

# 4B. Frontend Jest unit tests & LCOV coverage (isolated from parent workspaces)
cd ~/devops-prd-project
rm -rf /tmp/frontend-test
cp -r projects/boutique-microservices/frontend /tmp/frontend-test
(
  cd /tmp/frontend-test
  npm install --legacy-peer-deps --no-audit >/dev/null
  CI=true npx react-scripts test --coverage --watchAll=false --coverageReporters=lcov --coverageReporters=text
  sed -i 's|^SF:src/|SF:frontend/src/|g' coverage/lcov.info
)
mkdir -p projects/boutique-microservices/frontend/coverage
cp /tmp/frontend-test/coverage/lcov.info projects/boutique-microservices/frontend/coverage/lcov.info
```

---

### Step 5: Code Quality & SAST (`tsc` + Backend Coverage + `Trivy Config` + `SonarQube`)

```bash
cd ~/devops-prd-project

# 5A. Compile backend TypeScript services & generate backend LCOV coverage
mkdir -p projects/boutique-microservices/backend/coverage
: > projects/boutique-microservices/backend/coverage/lcov.info
for SVC in auth gateway orders product-service user-service; do
  echo "=== Building & testing coverage: $SVC ==="
  (cd "projects/boutique-microservices/backend/services/$SVC" && npm install --no-audit >/dev/null && npm run build)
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
for LEGACY_JS in product-service/src/server.js product-service/src/server-fixed.js user-service/src/server.js; do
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
(cd projects/boutique-microservices/backend/services/order-service && node --check src/server.js)

# 5B. Trivy IaC / Config SAST (reads .trivyignore automatically)
trivy config --severity CRITICAL,HIGH .
# Expected: 0 HIGH/CRITICAL misconfigurations

# 5C. Run SonarQube Scanner from projects/boutique-microservices (reads sonar-project.properties + LCOV coverage automatically)
cd ~/devops-prd-project/projects/boutique-microservices
docker run --rm \
  --network host \
  -e SONAR_HOST_URL="http://127.0.0.1:9000" \
  -e SONAR_TOKEN="<YOUR_SONAR_TOKEN>" \
  -v "$(pwd):/usr/src" \
  sonarsource/sonar-scanner-cli
```

* **Verify in SonarQube UI**: Open `http://<EC2-PUBLIC-IP>:9000/dashboard?id=boutique-microservices` → check **Quality Gate (Passed)**, **Bugs**, **Vulnerabilities**, **Security Hotspots**, and **Code Smells**.

---

### Step 6: Application Build (Isolated React & TypeScript Compile)

```bash
cd ~/devops-prd-project

# 6A. Compile 5 TypeScript backend services -> dist/index.js
for SVC in auth gateway orders product-service user-service; do
  (cd "projects/boutique-microservices/backend/services/$SVC" && npm install --no-audit && npm run build)
  ls -lh "projects/boutique-microservices/backend/services/$SVC/dist/index.js"
done
(cd projects/boutique-microservices/backend/services/order-service && npm install --omit=dev --no-audit && node --check src/server.js)

# 6B. Build React frontend in isolated /tmp/frontend-build (avoids workspace hoisting conflicts)
rm -rf /tmp/frontend-build
cp -r projects/boutique-microservices/frontend /tmp/frontend-build
(
  cd /tmp/frontend-build
  CI=false GENERATE_SOURCEMAP=false DISABLE_ESLINT_PLUGIN=true TSC_COMPILE_ON_ERROR=true \
  NODE_OPTIONS="--max-old-space-size=2048" \
  npm install --legacy-peer-deps --no-audit
  npm run build
  ls -lh build/index.html build/static/js/main.*.js
)
```

---

### Step 7: Container Build (Docker BuildKit)

```bash
cd ~/devops-prd-project
TAG="nonprod-$(git rev-parse --short HEAD)"

for SVC in auth gateway orders order-service product-service user-service; do
  echo "=== Building $SVC:$TAG ==="
  DOCKER_BUILDKIT=1 docker build -t "$SVC:$TAG" "projects/boutique-microservices/backend/services/$SVC"
done

echo "=== Building frontend:$TAG ==="
DOCKER_BUILDKIT=1 docker build -t "frontend:$TAG" "projects/boutique-microservices/frontend"

# Verify non-root user & removed npm in built images
docker run --rm "auth:$TAG" id
# Expected: uid=1001(nodejs) gid=1001(nodejs)
docker run --rm "frontend:$TAG" id
# Expected: uid=101(nginx) gid=101(nginx)
```

---

### Step 8: Container Security Scan (Trivy Image Scan)

```bash
cd ~/devops-prd-project
TAG="nonprod-$(git rev-parse --short HEAD)"

for SVC in auth gateway orders order-service product-service user-service frontend; do
  echo "=== Scanning $SVC:$TAG ==="
  trivy image --severity CRITICAL,HIGH --ignore-unfixed "$SVC:$TAG"
done
# Expected: Total: 0 (HIGH: 0, CRITICAL: 0) on every image
```

---

### Step 9: AWS IAM & Amazon ECR Login

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION="us-east-1"

aws ecr get-login-password --region "$REGION" | \
  docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
# Expected: Login Succeeded
```

---

### Step 10: Push Images to Amazon ECR & Live Smoke Test on Ports 3000/3001

```bash
cd ~/devops-prd-project
TAG="nonprod-$(git rev-parse --short HEAD)"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION="us-east-1"

# 10A. Tag and push all 7 non-production images to ECR
for SVC in auth gateway orders order-service product-service user-service frontend; do
  ECR_URI="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com/boutique-${SVC}"
  docker tag "${SVC}:${TAG}" "${ECR_URI}:${TAG}"
  docker tag "${SVC}:${TAG}" "${ECR_URI}:nonprod-latest"
  docker push "${ECR_URI}:${TAG}"
  docker push "${ECR_URI}:nonprod-latest"
done

# 10B. Verify tags in AWS ECR
for SVC in auth gateway orders order-service product-service user-service frontend; do
  echo "=== ECR boutique-${SVC} ==="
  aws ecr describe-images --repository-name "boutique-${SVC}" --region "$REGION" --query "imageDetails[*].imageTags" --output text
done

# 10C. Live Docker Compose Smoke Test on Ubuntu (checks non-root frontend port 3000->8080 & gateway 3001)
cd ~/devops-prd-project/projects/boutique-microservices
docker compose up -d --build
docker ps
sudo ss -tulpn | grep -E '3000|3001'
curl -I http://127.0.0.1:3000
curl -s http://127.0.0.1:3001/health
```

---

## 6. Part D: Troubleshooting Matrix & Free Tier Cleanup

| Error / Symptom | Root Cause | Fix |
| :--- | :--- | :--- |
| **OWASP Dependency-Check returns HTTP `403` / hangs** | Missing or rate-limited `NVD_API_KEY`. | Request free key at `nvd.nist.gov`, pass `--nvdApiKey` locally, or add secret `NVD_API_KEY` in GitHub. |
| **SonarQube container exits with exit code `1` or `78`** | `vm.max_map_count` too low or insufficient swap/RAM. | Run `sudo sysctl -w vm.max_map_count=262144` and confirm 4GB swap is active (`free -h`). |
| **Browser cannot reach `http://<EC2-IP>:9000` or `:3000`** | EC2 Security Group blocks port OR process bound to `127.0.0.1`. | Run `sudo ss -tulpn \| grep 9000` (must show `0.0.0.0:9000`), allow port in EC2 SG, or use `ssh -L`. |
| **`trivy fs` flags `package-lock.json` findings** | Temporary lockfile left behind after `npm audit` or OWASP scan. | Run `find projects/boutique-microservices -maxdepth 4 -name "package-lock.json" -delete`. |
| **React build fails inside `projects/boutique-microservices/frontend`** | Monorepo workspace hoisting pulls backend `typescript@^5.2.2`. | Always build frontend in isolated `/tmp/frontend-build`. |
| **Email report skipped in GitHub Actions** | Missing one of `SMTP_HOST`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_TO`. | Check `6. Pipeline Summary & Email Report` summary text and verify secrets in Repo Settings. |

### Cleanup After Live Testing (Saves Free Tier RAM & Disk)

```bash
# 1. Stop local boutique Docker Compose stack
cd ~/devops-prd-project/projects/boutique-microservices
docker compose down

# 2. Stop SonarQube when not scanning (keeps data in sonarqube_data volume)
docker stop sonarqube
# To start again later: docker start sonarqube

# 3. Clean temporary files and unused images
rm -rf /tmp/frontend-build /tmp/owasp-reports /tmp/trivy-*.json
docker image prune -f
```
