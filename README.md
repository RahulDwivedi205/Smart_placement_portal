# CampusConnect Pro

Campus placement portal that explains who can apply, shows sentence-level skill evidence behind each resume match, and keeps students, recruiters, and placement officers synchronized on one shared application record.

## Quick Start (Fresh Checkout)

### Prerequisites
- Node.js 18+ (tested on Node 25)
- MongoDB 6+ (replica set recommended for multi-document transactions; standalone supported with fallback)

### 1. Backend Setup
```bash
cd backend
cp .env.example .env
npm install
npm run seed   # optional: seeds a fictional sample drive
npm run dev    # starts API on http://localhost:5000
```

### 2. Frontend Setup
```bash
cd frontend
cp .env.example .env
npm install
npm run dev    # starts Vite dev server on http://localhost:3000
```

### 3. Try Without Creating an Account
Open the login page and click **Try a sample drive (Guest Demo)**. This creates an isolated guest session (`guest_<id>`) with linked **Student**, **Recruiter**, and **Placement Officer** views and a **Reset** button in the top bar.

## Key Engineering Guarantees
- **Identity**: All application reads/writes use `StudentProfile._id`, resolved from the authenticated user.
- **Unified Eligibility**: One `EligibilityService.evaluateEligibility` function powers `/student/jobs/eligible`, `/student/jobs/browse`, and `/student/jobs/:jobId/apply`.
- **Shared Timeline & Stale Protection**: One `ApplicationWorkflowService` enforces the 8 valid states (`applied`, `under_review`, `shortlisted`, `interview_scheduled`, `interview_completed`, `selected`, `rejected`, `withdrawn`) with optimistic concurrency (`version`).
- **Atomic Interview Scheduling**: `POST /company/applications/:applicationId/interview` validates future start time, duration, interviewer, and meeting link/venue, rejects overlapping slots, and updates `InterviewRound`, `Application`, and `Notification` together.
- **Skill Evidence**: `SkillEvidenceService` extracts sentence-level citations with approved aliases (`NodeJS` -> `Node.js`), whole-term boundaries (`Java` never matches `JavaScript`), and negation flagging (`No Docker experience`), returning exact counts like `2 of 3` or `No skills specified`.

## Running Tests
```bash
cd backend
npm test
```

```bash
cd frontend
npm run build
```
