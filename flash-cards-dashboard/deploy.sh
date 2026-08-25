#!/bin/bash

# === Configuration ===
USER="root"
HOST="217.154.210.47"
PASSWORD="YctK0aWk"  # Replace with your actual password
REMOTE_PATH="/root/projects/nginx"
BUILD_PATH="dist/student-system-frontend/browser"

# === Step 1: Build Angular Project ===
echo "🛠 Building Angular project..."
#npm install
#ng build --configuration production
yes y | npm run build


# === Step 2: Upload build to VPS (temporary folder) ===
echo "📤 Uploading build to VPS..."
sshpass -p "$PASSWORD" scp -r "$BUILD_PATH" "$USER@$HOST:$REMOTE_PATH/tmp-build"

# === Step 3: Replace old 'html' folder with the new build 
echo "🔁 Replacing 'html' folder on VPS..."

sshpass -p "$PASSWORD" ssh "$USER@$HOST" << EOF
  cd "$REMOTE_PATH"
  rm -rf html
  mv tmp-build html
  docker restart projects-nginx-1
  echo "✅ Deployment completed successfully."
EOF
