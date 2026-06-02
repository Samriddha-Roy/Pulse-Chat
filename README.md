# 💬 PulseChat: Real-Time Intelligent Collaboration Platform

PulseChat is a next-generation, high-performance real-time chat and collaboration application that combines classic communication features with advanced AI assistance and low-latency audio/video calling.

Designed with a robust monorepo architecture, PulseChat delivers a Discord-like communication experience enhanced with automated meeting transcription, live summaries, and tone-aware smart replies.

---

## 🏗️ System Architecture

PulseChat is built on a decoupled Client-Server architecture utilizing WebSockets for real-time events, WebRTC for media streams, Express.js for REST endpoints, and a database layer powered by Prisma ORM.

### High-Level Architecture Diagram

```mermaid
graph TD
    subgraph Client [Frontend React Client]
        UI["React UI (Tailwind CSS, Lucide Icons)"]
        State["State Management (Zustand)"]
        WS_Client["Socket.io Client"]
        WebRTC["WebRTC Media Engines"]
    end

    subgraph API [Backend API Gateway & Express Server]
        Exp["Express.js Server"]
        WS_Server["Socket.io Server (Real-time & Signaling)"]
        Middlewares["Middlewares (Rate Limiter, Helmet, CORS, Sanitizer)"]
        Services["Service Layer (Auth, Message, Upload, AI, Translation)"]
    end

    subgraph Storage [Storage Layer]
        DB[("PostgreSQL / SQLite Database")]
        Cloud["S3 Compatible Bucket (Backblaze B2 / R2)"]
        Local["Local Uploads Fallback"]
    end

    subgraph External [External Services]
        OpenRouter["OpenRouter / OpenAI LLM APIs"]
        Twilio["Twilio (STUN/TURN Credentials)"]
    end

    UI --> State
    State --> WS_Client
    State --> WebRTC
    
    WS_Client <-->|WebSockets / Handshake| WS_Server
    UI -->|HTTP Requests| Exp
    
    Exp --> Middlewares
    Exp --> Services
    WS_Server --> Services
    
    Services --> DB
    Services --> Cloud
    Services --> Local
    
    Services -->|Context & Summaries| OpenRouter
    Services -->|STUN/TURN Credentials| Twilio
    WebRTC <-->|Direct Media Stream| WebRTC
```

---

## ⚡ Core Workflows & Pipelines

### 1. Audio/Video Calling & WebRTC Signaling Workflow
The call workflow uses Socket.IO as a signaling channel to establish direct WebRTC peer connections. It integrates a 30-second ringing timeout and checks recipient presence to prevent call failures.

```mermaid
sequenceDiagram
    autonumber
    actor Caller as Caller (User A)
    participant WS as Socket.IO Server
    participant DB as Database (Prisma)
    actor Receiver as Receiver (User B)

    Caller->>WS: CALL_INITIATE { receiverId, type, roomId }
    WS->>DB: Create Call record (status: RINGING)
    
    alt Receiver is Offline
        WS->>DB: Update Call status to MISSED
        WS-->>Caller: CALL_REJECTED { status: OFFLINE }
    else Receiver is Busy (Already in another call)
        WS-->>Caller: CALL_REJECTED { status: BUSY }
    else Receiver is Online & Available
        WS->>WS: Start 30s ringing timeout
        WS-->>Caller: CALL_RINGING { roomId, callId }
        WS-->>Receiver: CALL_INITIATE { roomId, caller, type }
        
        alt Call Accepted
            Receiver->>WS: CALL_ACCEPTED { roomId }
            WS->>WS: Clear ringing timeout
            WS->>DB: Update Call status to ONGOING
            WS-->>Caller: CALL_ACCEPTED { startTime }
            WS-->>Receiver: CALL_ACCEPTED { startTime }
            Note over Caller,Receiver: WebRTC Peer Connection negotiation starts
            Caller->>WS: WEBRTC_OFFER { sdp }
            WS-->>Receiver: WEBRTC_OFFER { sdp }
            Receiver->>WS: WEBRTC_ANSWER { sdp }
            WS-->>Caller: WEBRTC_ANSWER { sdp }
            Caller->>WS: WEBRTC_ICE { candidate }
            WS-->>Receiver: WEBRTC_ICE { candidate }
            Note over Caller,Receiver: Direct Audio/Video Stream Established
        else Call Rejected / Rings Out
            Receiver->>WS: CALL_REJECTED { roomId }
            WS->>WS: Clear ringing timeout
            WS->>DB: Update Call status to REJECTED
            WS-->>Caller: CALL_REJECTED { status: REJECTED }
        end
    end
```

### 2. Live Meeting Transcription & AI Notes Compilation
During a voice call or meeting, transcripts are received as chunks over WebSockets. The system dynamically updates notes on the fly.

```mermaid
sequenceDiagram
    autonumber
    actor User as Meeting Participant
    participant WS as Socket.IO Server
    participant AI as AIService
    participant DB as Database (Prisma)
    
    User->>WS: meeting_transcript_chunk { text, meetingId }
    WS->>DB: Save MeetingTranscript
    WS-->>WS: Increment transcript count
    
    alt Transcript count reaches a multiple of 5
        WS->>DB: Fetch all transcripts for meeting
        WS->>AI: generateMeetingNotesText(allTranscripts)
        AI->>AI: Request LLM Completion (OpenRouter)
        AI-->>WS: Return structured Markdown notes
        WS->>DB: Save MeetingNotes (cached)
        WS-->>User: meeting_notes_updated { notes }
    end
```

---

## 🛠️ Technology Stack

### Frontend
* **Core**: React 19, JavaScript (Vite-powered development and compilation)
* **State Management**: Zustand (highly decoupled stores for calls, sockets, chat, and voice rooms)
* **Styling**: Tailwind CSS with custom theme variables
* **Icons & Animation**: Lucide React
* **Real-time Interface**: Socket.io Client & WebRTC (SimplePeer / RTCPeerConnection)

### Backend
* **Runtime**: Node.js (ES Modules syntax)
* **Framework**: Express.js
* **Database Layer**: Prisma ORM with PostgreSQL (supporting SQLite for testing/development fallback)
* **Real-time Networking**: Socket.IO
* **Cloud Storage**: S3-compatible SDK (supports Cloudflare R2 or Backblaze B2)
* **Security & Optimization**:
  * Helmet (HTTP response header protection)
  * Express Rate Limit (strict thresholds on login/registration, generic API protection)
  * XSS input sanitization middleware
  * Cookie-Parser (secure HTTPOnly authentication tokens)

---

## 🗃️ Database Schema Summary

The relational database schema is structured around real-time operations and tracking AI usage limits. Below is an overview of the key Prisma models:

| Model | Purpose | Primary Relations |
| :--- | :--- | :--- |
| **`User`** | Stores profile credentials, statuses, lockouts, and presence. | `Participant`, `Message`, `CallParticipant`, `VoiceRoomMember` |
| **`Conversation`** | Tracks chat channels and direct message threads (1-to-1 or Group). | `Participant`, `Message`, `ConversationSummary`, `GroupDigest` |
| **`Participant`** | Join model resolving user memberships in conversations. | `User`, `Conversation` |
| **`Message`** | Stores text content, file attachments, and delivery markers. | `Conversation`, `User`, `MessageTranslation` |
| **`Call`** | Records WebRTC audio/video sessions, status, and duration. | `CallParticipant`, `CallEvent` |
| **`VoiceRoom`** | Manages Discord-like persistent voice channel spaces. | `User` (Owner), `VoiceRoomMember` |
| **`Meeting`** | Sessions created inside calls or voice rooms to attach transcripts. | `MeetingNotes`, `MeetingTranscript` |
| **`MeetingNotes`** | Structured AI-generated markdown notes and action item logs. | `Meeting` |
| **`GroupDigest`** | Cached catch-up digests summarizing unread messages. | `User`, `Conversation` |
| **`AIAssistantUsage`** | Records daily token consumption for each user. | `User` |

---

## 📡 Core API Endpoints

### 🔐 Authentication
* `POST /api/auth/register` — Register a new account (Rate-limited).
* `POST /api/auth/login` — Login and set HTTPOnly JWT cookie (Rate-limited).
* `POST /api/auth/logout` — Revoke and clean cookies.

### 💬 Chat & Messages
* `GET /api/chats` — Retrieve user conversation lists.
* `POST /api/chats` — Create group or private conversation threads.
* `GET /api/messages/:conversationId` — Paginated message history logs.

### 📞 Calls & Voice Rooms
* `POST /api/calls/token` — Retrieve ephemeral Twilio STUN/TURN credentials.
* `GET /api/voice-rooms` — List public voice rooms.
* `POST /api/voice-rooms` — Create a public or private voice channel.

### 🤖 AI Utilities & Assistants
* `POST /api/ai/command` — Direct SSE stream for command palette actions (`/summarize`, `/reply`, `/translate`, `/notes`, `/actionitems`, `/rewrite`).
* `POST /api/ai/smart-replies` — Get 3 writing-style matching response suggestions.
* `POST /api/ai/digest` — Generate 30-second catch-up summaries for missed messages.
* `GET /api/ai/usage` — View remaining daily AI quota tokens.

### ☁️ File Uploads
* `POST /api/upload` — Direct upload handler (Cloud S3 with local fallback).
* `POST /api/upload/presign` — Generate secure client-side S3 presigned URL.

---

## ⚙️ Environment Configuration

Set up a `.env` file in the `/backend` folder. Reference the variables below:

```ini
# Server Config
PORT=5000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173

# Database (PostgreSQL / SQLite Connection URL)
DATABASE_URL="postgresql://user:password@localhost:5432/pulsechat?schema=public"

# JWT Secrets
JWT_SECRET="your_jwt_secret_key"
JWT_REFRESH_SECRET="your_jwt_refresh_secret_key"

# S3 Compatible File Storage (Backblaze B2 / Cloudflare R2 / AWS S3)
AWS_ACCESS_KEY_ID="your_access_key"
AWS_SECRET_ACCESS_KEY="your_secret_access_key"
AWS_REGION="us-east-1"
AWS_BUCKET_NAME="pulsechat-uploads"
AWS_ENDPOINT="https://s3.us-east-1.amazonaws.com" # Or custom endpoint for B2/R2

# AI / LLM Configuration (OpenRouter or OpenAI compatible API)
AI_PROVIDER="openrouter"
AI_API_KEY="your_openrouter_api_key"
AI_BASE_URL="https://openrouter.ai/api/v1"
AI_MODEL="google/gemini-2.5-flash"
AI_DAILY_TOKEN_LIMIT=50000

# Twilio Credentials (STUN/TURN Credentials)
TWILIO_ACCOUNT_SID="your_twilio_sid"
TWILIO_AUTH_TOKEN="your_twilio_auth_token"
```

---

## 🚀 Getting Started

### Prerequisites
* **Node.js** (v18.x or above)
* **npm** or **yarn**
* **PostgreSQL** or **SQLite** database instance

### Quick Install

1. **Clone the Repository:**
   ```bash
   git clone <repo-url>
   cd pulsechat
   ```

2. **Backend Setup:**
   ```bash
   cd backend
   # Install dependencies
   npm install

   # Setup Environment File
   cp .env.example .env # Update credentials inside .env

   # Run Database Migrations
   npm run prisma:migrate

   # Seed initial database values
   npx prisma db seed

   # Start Nodemon Dev Server
   npm run dev
   ```

3. **Frontend Setup:**
   ```bash
   cd ../frontend
   # Install dependencies
   npm install

   # Setup Environment File
   cp .env.example .env

   # Start Vite Dev Server
   npm run dev
   ```

4. **Verify Application Health:**
   * Frontend will be accessible at: `http://localhost:5173`
   * Backend API base URL: `http://localhost:5000`
   * Check Server Diagnostics: `http://localhost:5000/api/diagnostics`
