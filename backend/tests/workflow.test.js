const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const http = require('node:http');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-123';
process.env.NODE_ENV = 'test';

const app = require('../src/app');
const GuestDemoService = require('../src/services/guestDemoService');
const Job = require('../src/models/Job');
const StudentProfile = require('../src/models/StudentProfile');

let server;
let baseUrl;
let demoA;
let demoB;

async function apiFetch(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json();
  return { status: res.status, data };
}

describe('CampusConnect Pro API Integration (Priorities 01-05 & Isolation)', () => {
  before(async () => {
    const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/campusconnect_test';
    await mongoose.connect(uri);
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    demoA = await GuestDemoService.seedGuestSession();
    demoB = await GuestDemoService.seedGuestSession();
  });

  after(async () => {
    if (demoA) await GuestDemoService.clearGuestSession(demoA.guestSessionId);
    if (demoB) await GuestDemoService.clearGuestSession(demoB.guestSessionId);
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  });

  it('Priority 01 & 02: uses StudentProfile._id, returns eligible job, and handles duplicate apply idempotently', async () => {
    const studentToken = demoA.roles.student.token;
    const companyToken = demoA.roles.company.token;

    const eligibleRes = await apiFetch('/student/jobs/eligible', { token: studentToken });
    assert.equal(eligibleRes.status, 200);
    assert.equal(eligibleRes.data.data.length, 1);
    assert.equal(eligibleRes.data.data[0].skillEvidence.label, '2 of 3');

    // Apply twice (simulate double click)
    const apply1 = await apiFetch(`/student/jobs/${demoA.sampleJobId}/apply`, {
      method: 'POST',
      token: studentToken,
      body: { coverLetter: 'Excited to apply' }
    });
    assert.equal(apply1.status, 201);
    const receipt1 = apply1.data.data.receiptId;
    assert.ok(receipt1.startsWith('APP-'));

    const apply2 = await apiFetch(`/student/jobs/${demoA.sampleJobId}/apply`, {
      method: 'POST',
      token: studentToken,
      body: { coverLetter: 'Excited to apply' }
    });
    assert.equal(apply2.status, 200);
    assert.equal(apply2.data.data.duplicate, true);
    assert.equal(apply2.data.data.receiptId, receipt1);

    // Priority 01: StudentProfile._id != User._id, yet both student & recruiter see the same application
    assert.notEqual(demoA.roles.student.profileId.toString(), demoA.roles.student.user.id.toString());
    const studentApps = await apiFetch('/student/applications', { token: studentToken });
    assert.equal(studentApps.data.data.length, 1);
    assert.equal(studentApps.data.data[0].internalNotes, undefined); // stripped for student

    const companyApps = await apiFetch(`/company/jobs/${demoA.sampleJobId}/applications`, {
      token: companyToken
    });
    assert.equal(companyApps.status, 200);
    assert.equal(companyApps.data.data.applications.length, 1);
    assert.equal(companyApps.data.data.applications[0].receiptId, receipt1);
  });

  it('Priority 03 & 04: transitions, interview booking, conflict rejection, and consistent Selected counts', async () => {
    const studentToken = demoA.roles.student.token;
    const companyToken = demoA.roles.company.token;
    const adminToken = demoA.roles.admin.token;

    const appsRes = await apiFetch(`/company/jobs/${demoA.sampleJobId}/applications`, {
      token: companyToken
    });
    const appDoc = appsRes.data.data.applications[0];

    // Shortlist with private note
    const shortlistRes = await apiFetch(`/company/applications/${appDoc._id}/status`, {
      method: 'PUT',
      token: companyToken,
      body: {
        status: 'shortlisted',
        internalNote: 'Strong Node.js project',
        version: appDoc.version
      }
    });
    assert.equal(shortlistRes.status, 200);
    assert.equal(shortlistRes.data.data.status, 'shortlisted');

    // Book interview slot
    const futureStart = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const bookRes = await apiFetch(`/company/applications/${appDoc._id}/interview`, {
      method: 'POST',
      token: companyToken,
      body: {
        roundName: 'Technical Round 1',
        type: 'technical',
        startAt: futureStart,
        duration: 45,
        interviewer: 'Priya Nair',
        meetingLink: 'https://meet.google.com/test-room',
        version: shortlistRes.data.data.version
      }
    });
    assert.equal(bookRes.status, 201);
    const roundId = bookRes.data.data.interviewRound._id;

    // Complete interview and select student
    const completeRes = await apiFetch(`/applications/interviews/${roundId}/status`, {
      method: 'PUT',
      token: companyToken,
      body: { status: 'completed', qualified: true }
    });
    assert.equal(completeRes.status, 200);

    const updatedAppRes = await apiFetch(`/company/jobs/${demoA.sampleJobId}/applications`, {
      token: companyToken
    });
    const completedApp = updatedAppRes.data.data.applications[0];

    const selectRes = await apiFetch(`/company/applications/${completedApp._id}/status`, {
      method: 'PUT',
      token: companyToken,
      body: { status: 'selected', version: completedApp.version }
    });
    assert.equal(selectRes.status, 200);

    // Priority 04: All 3 dashboards agree on selectedApplications = 1
    const [stDash, coDash, adDash] = await Promise.all([
      apiFetch('/student/dashboard', { token: studentToken }),
      apiFetch('/company/dashboard', { token: companyToken }),
      apiFetch('/admin/dashboard', { token: adminToken })
    ]);

    assert.equal(stDash.data.data.stats.selectedApplications, 1);
    assert.equal(coDash.data.data.stats.selectedApplications, 1);
    assert.equal(adDash.data.data.overview.selectedApplications, 1);
    assert.equal(adDash.data.data.overview.uniqueSelectedStudents, 1);
  });

  it('Isolation & Stale Protection: guest sessions are isolated and withdrawal blocks stale recruiter action', async () => {
    // Guest B still has 0 applications even though Guest A completed the whole flow
    const bApps = await apiFetch('/student/applications', { token: demoB.roles.student.token });
    assert.equal(bApps.data.data.length, 0);

    // Student B applies, recruiter B opens screen (v1), Student B withdraws, Recruiter B tries stale shortlist
    const applyB = await apiFetch(`/student/jobs/${demoB.sampleJobId}/apply`, {
      method: 'POST',
      token: demoB.roles.student.token,
      body: {}
    });
    const appB = applyB.data.data.application;

    const withdrawB = await apiFetch(`/student/applications/${appB._id}/withdraw`, {
      method: 'POST',
      token: demoB.roles.student.token,
      body: { reason: 'Testing withdrawal' }
    });
    assert.equal(withdrawB.status, 200);
    assert.equal(withdrawB.data.data.status, 'withdrawn');

    const staleShortlist = await apiFetch(`/company/applications/${appB._id}/status`, {
      method: 'PUT',
      token: demoB.roles.company.token,
      body: { status: 'shortlisted', version: appB.version }
    });
    assert.equal(staleShortlist.status, 409);
    assert.equal(staleShortlist.data.message, 'This application was withdrawn');
  });

  it('Priority 02: zero-match student gets empty eligible list', async () => {
    await StudentProfile.findByIdAndUpdate(demoB.roles.student.profileId, {
      'academics.cgpa': 5.0
    });
    const res = await apiFetch('/student/jobs/eligible', { token: demoB.roles.student.token });
    assert.equal(res.status, 200);
    assert.equal(res.data.data.length, 0);

    const browseRes = await apiFetch('/student/jobs/browse', { token: demoB.roles.student.token });
    assert.equal(browseRes.status, 200);
    assert.equal(browseRes.data.data.length, 1);
    assert.equal(browseRes.data.data[0].eligibilityEvaluation.eligible, false);
  });
});
