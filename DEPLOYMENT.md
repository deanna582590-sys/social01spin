# Social Spin Production Deployment Guide

## Runtime Architecture

Social Spin runs as an Express + SQLite application:
- **Frontend**: Vite + React 19 + Tailwind CSS (compiled into `/dist`).
- **Backend**: Express + SQLite (`better-sqlite3` database saved in `data/socialspin.db`).

> [!IMPORTANT]
> Because SQLite stores data (user accounts, game sessions, wallet deposits, support chats) in `data/socialspin.db`, the server **must run on a host with a persistent disk** (such as Render with a persistent disk, Railway with a volume, or a Linux VPS like DigitalOcean / Hetzner with PM2). Do not deploy to ephemeral serverless platforms like Vercel or Netlify without persistent storage.

## Required Environment Variables

```env
NODE_ENV=production
PORT=3000
APP_URL=https://your-domain.com
SESSION_SECRET=a_very_secure_random_string_of_at_least_32_characters
ADMIN_PASSCODE=your_secret_admin_bootstrap_passcode
```

Optional (for emails and integrations):
```env
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxx
MAIL_FROM=Social Spin <no-reply@your-domain.com>
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

---

## Push Notifications (phone & desktop alerts)

Players and admins can get a real notification on their phone/computer, even when the site is closed.
No new packages and no extra setup are needed — it works after a normal redeploy.

- **Players**: a "Never miss a reply" card appears on the dashboard (and a toggle on the Notifications page). They tap **Turn on** and allow notifications. They are alerted when support replies and when an admin sends a broadcast.
- **Admins**: tap **Enable alerts** in the top bar of `/admin` on each device. They are alerted whenever a player starts a chat or sends a message.
- **iPhone / iPad**: Apple only allows web notifications for sites added to the Home Screen (iOS 16.4+). Open the site in Safari → Share → **Add to Home Screen** → open it from the home screen → turn notifications on. Android and desktop browsers work directly.
- The site must be served over HTTPS (Railway/Render domains are).
- VAPID keys are generated automatically and saved in the database (`data/socialspin.db`, so keep the volume mounted). Optionally set `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` as Variables so they survive a database reset (see `.env.example` for the generator command). If the keys ever change, people just need to turn notifications off and on again.
- Notifications are skipped while the site is open and in front of the user (the in-app sound/badge handles that).

---

## Option 1: Deploy to Render (Easiest with render.yaml)

Render supports pre-configured blueprints using the included `render.yaml` file.

1. **Push your code to GitHub / GitLab**.
2. Go to [render.com](https://render.com) and create an account.
3. Click **New +** -> **Blueprint**.
4. Connect your GitHub repository.
5. Render detects `render.yaml` automatically:
   - Sets build command: `npm install && npm run build`
   - Sets start command: `npm start`
   - Configures a persistent 1GB disk mounted at `/opt/render/project/src/data` (for SQLite persistence & chat uploads)
   - Health check: `/api/health`
6. In **Environment Variables**, add:
   - `SESSION_SECRET`: Generate a 32+ character random string (e.g. `openssl rand -hex 32`).
   - `ADMIN_PASSCODE`: Choose a strong password for initial admin creation.
   - `APP_URL`: Your Render URL (e.g., `https://socialspin-app.onrender.com`) or custom domain.
7. Click **Apply**.
8. Once deployed:
   - Visit `https://your-url/admin`
   - Enter your `ADMIN_PASSCODE` to bootstrap your primary admin account.

---

## Option 2: Deploy to Railway (Recommended for Best Performance)

Railway is extremely fast and provides automated CI/CD directly from GitHub.

1. **Push your code to GitHub**.
2. Go to [railway.com](https://railway.com) and sign in with GitHub.
3. Click **New Project** -> **Deploy from GitHub repo**.
4. Select your repository.
5. **Add Persistent Volume (Critical for SQLite & File Uploads)**:
   - Click on your newly created service.
   - Go to the **Volumes** tab.
   - Click **+ Add Volume**.
   - Set **Mount Path** to: `/app/data` (Railway runs apps inside `/app`).
   - This ensures your database (`socialspin.db`) and user chat attachments (`chat-uploads`) are never lost between redeploys.
6. **Set Environment Variables**:
   - Go to the **Variables** tab and click **RAW Editor** or add:
     ```env
     NODE_ENV=production
     SESSION_SECRET=paste_a_secure_32_char_random_key_here
     ADMIN_PASSCODE=your_secret_admin_bootstrap_passcode
     APP_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
     ```
7. **Generate Public Domain**:
   - Go to the **Settings** tab.
   - Under **Networking** -> **Public Networking**, click **Generate Domain**.
   - Railway will provide a live HTTPS URL (e.g. `socialspin-production.up.railway.app`).
8. Railway will build (`npm run build`) and launch (`npm start`) automatically.

---

## Option 3: Deploy to a Linux VPS (DigitalOcean / Hetzner / AWS EC2)

For total control with low latency and dedicated resources:

### 1. Server Prerequisites
On an Ubuntu 22.04 or 24.04 LTS server:
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git build-essential nginx

# Install Node.js 20 or 22
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Install PM2 process manager
sudo npm install -g pm2
```

### 2. Clone and Setup
```bash
# Clone repository
git clone <your-repo-url> /var/www/socialspin
cd /var/www/socialspin

# Install dependencies and build frontend
npm install
npm run build

# Create production .env file
cp .env.example .env
nano .env
```
Ensure `SESSION_SECRET`, `ADMIN_PASSCODE`, and `APP_URL` are configured in `/var/www/socialspin/.env`.

### 3. Start with PM2
```bash
pm2 start "npm start" --name socialspin
pm2 save
pm2 startup
```

### 4. Configure Nginx Reverse Proxy
Create `/etc/nginx/sites-available/socialspin`:
```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site and install SSL with Certbot:
```bash
sudo ln -s /etc/nginx/sites-available/socialspin /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Free automatic SSL
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

---

## Post-Deployment Checklist

1. [ ] Check health endpoint: `curl https://your-domain.com/api/health` should return `{"ok":true}`.
2. [ ] Visit `https://your-domain.com/admin` and create the main administrator with your `ADMIN_PASSCODE`.
3. [ ] Test registration, login, games lobby, chat widget, and cashier modal.
4. [ ] Ensure regular backups of `/data/socialspin.db`.

## Supabase Auth (email verification + Google sign-in)

Set these two variables on the server (Render → Environment). They are public-safe values:

```env
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

In the Supabase dashboard:
1. **Authentication → Sign In / Providers → Email**: turn **Confirm email** ON. (The server refuses email sign-ups if this is off.)
2. **Authentication → Sign In / Providers → Google**: enabled, with your Google client ID/secret. In Google Cloud, the authorized redirect URI is `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. **Authentication → URL Configuration**: set **Site URL** to your `APP_URL` and add it (and `http://localhost:3000`) under **Redirect URLs**.
4. **Authentication → SMTP Settings**: Supabase's built-in mailer only sends a few emails per hour. Use custom SMTP (e.g. Resend SMTP: host `smtp.resend.com`, port `465`, user `resend`, password = your Resend API key, sender = `MAIL_FROM`) so verification emails reliably arrive.
