
# GetYatra — Temporary Car-Driver Booking Platform

GetYatra is a full-stack web and mobile application built with the **MERN stack**, **Socket.io**, and **Leaflet.js** that enables vehicle owners to hire verified temporary drivers for their own cars with per-kilometer or per-hour pricing, 4-digit pickup OTP verification, real-time GPS tracking, in-app inboxes, and post-ride ratings.

---

## Key Features

* **Multi-Role Portals:** Dedicated workflows and dashboards for **Customers**, **Drivers**, and **Administrators**.
* **Encrypted Driver Verification:** Admin onboarding with driving license and police verification uploads secured using **AES-256-CBC** encryption.
* **Flexible Fare Plans & Booking:** Supports per-kilometer and per-hour driver hiring with pickup/drop location selection and 4-digit pickup OTP generation.
* **Real-Time Telemetry & Duty Toggle:** Live driver availability toggling (`PUT /api/users/availability/:id`), instant ride requests, and live map tracking powered by **Socket.io** and **Leaflet.js**.
* **In-App Inboxes & Ratings:** Persistent customer and driver notifications, trip completion modals, and dynamic average star-rating updates.

---

## Project Structure

```text
GetYatra/
├── getyatra-app/          # Vite + React frontend & mobile UI
│   ├── src/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── package.json
├── getyatra-backend/      # Node.js + Express + Socket.io + MongoDB backend
│   ├── controllers/
│   ├── models/
│   ├── routes/
│   ├── uploads/
│   ├── .env.example
│   ├── server.js
│   └── package.json
└── .gitignore

```

---

## Prerequisites

Make sure you have the following installed before setting up the project:

* **Node.js** (v18 or later recommended) and **npm**
* **Git**
* A **MongoDB Atlas** cluster (or local MongoDB instance)

---

## Installation Process

### 1. Clone the Repository

```bash
git clone [https://github.com/soniya0823/GetYatra.git](https://github.com/soniya0823/GetYatra.git)
cd GetYatra

```

### 2. Install Backend Dependencies

```bash
cd getyatra-backend
npm install

```

### 3. Install Frontend Dependencies

```bash
cd ../getyatra-app
npm install

```

---

## Configuration & Environment Variables

### Backend Configuration (`getyatra-backend/.env`)

Create a `.env` file inside `getyatra-backend/` (do not commit `.env` to GitHub) and configure the following variables:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=your_mongodb_atlas_connection_string
JWT_SECRET=your_strong_jwt_secret_key
DOCUMENT_ENCRYPTION_KEY=your_32_character_or_hex_encryption_key
CLIENT_URL=http://localhost:5173

```

### Frontend Configuration (`getyatra-app/.env`)

Create a `.env` file inside `getyatra-app/` to point the client to your backend API and Socket.io server:

```env
VITE_API_URL=http://localhost:5000
VITE_SOCKET_URL=http://localhost:5000

```

> **Note:** When deploying to production (such as Render for the backend and Vercel for the frontend), set `VITE_API_URL` and `VITE_SOCKET_URL` to your live backend URL and set `CLIENT_URL` on the backend to your live frontend URL. Also allow `0.0.0.0/0` in **MongoDB Atlas → Network Access** so hosted servers can connect.

---

## App Setup & Running Locally

Start the backend and frontend in two separate terminals:

### Step 1: Start the Backend Server

```bash
cd getyatra-backend
npm start

```

*(Or use `npm run dev` if Nodemon is configured in `package.json`.)*

### Step 2: Start the Frontend Development Server

```bash
cd getyatra-app
npm run dev

```

Open the local URL shown in the Vite terminal output (typically `http://localhost:5173`) in your browser to use the application.

---

## 3. Git & Public Deployment Checklist

* **Git Workflow (PowerShell)**
  * Initialize & stage: `git init` → `git add .` → `git commit -m "Initial commit: GetYatra full-stack driver booking app"` → `git branch -M main`
  * Connect & sync: `git remote add origin [https://github.com/soniya0823/GetYatra.git](https://github.com/soniya0823/GetYatra.git)` → `git pull origin main --allow-unrelated-histories` → `git push -u origin main`
  * Ongoing updates: `git add .` → `git commit -m "Your update message"` → `git push`
* **Public Hosting (Render + Vercel + MongoDB Atlas)**
  * **MongoDB Atlas:** Under **Network Access**, add `0.0.0.0/0` so hosted servers can connect.
  * **Backend (Render Web Service):** Connect `soniya0823/GetYatra`, set **Root Directory** to `getyatra-backend`, set **Build Command** to `npm install`, set **Start Command** to `node server.js`, add backend `.env` variables, and allow the Vercel origin in CORS/Socket.io.
  * **Frontend (Vercel):** Connect `soniya0823/GetYatra`, set **Root Directory** to `getyatra-app` (Vite preset / `dist` output), add `VITE_API_URL` and `VITE_SOCKET_URL` pointing to your Render backend URL, and deploy.

---

## 4. Project Diary Entry Template (Markdown)

Use this template for each entry in your project diary (`GetYatra — Dr. Rajashekar M B`)[cite: 1]:


* **DD Mon YYYY**
  * **Hours Worked:** 7
  * **Work Summary:** Detailed description of tasks completed during the session.
  * **Reference Links:** `https://example.com`
  * **Skills Used:** Skill 1, Skill 2, Skill 3
  * **Learnings / Outcomes:** Key technical outcomes, verifications, or improvements achieved.
  * **Blockers / Risks:** Any challenges encountered and how they were addressed.

```