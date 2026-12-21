import { useState, useEffect } from 'react';
import api from '../../api/axios';
import BackButton from '../../components/common/BackButton';
import { useNotification } from '../../context/NotificationContext';
import { APPLICATION_STATUS_LABELS } from '../../constants';
import {
  UserGroupIcon,
  CalendarIcon,
  DocumentMagnifyingGlassIcon,
  CheckCircleIcon
} from '@heroicons/react/24/outline';

const Applications = () => {
  const [jobs, setJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [stage, setStage] = useState('all');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeApp, setActiveApp] = useState(null);
  const [internalNote, setInternalNote] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [studentMessage, setStudentMessage] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const [slotModalApp, setSlotModalApp] = useState(null);
  const [slotForm, setSlotForm] = useState({
    roundName: 'Technical Interview',
    type: 'technical',
    startAt: '',
    duration: 45,
    interviewer: 'Priya Nair',
    meetingLink: 'https://meet.google.com/demo-slot',
    venue: ''
  });

  const { showNotification } = useNotification();

  const fetchJobs = async () => {
    try {
      const res = await api.get('/company/jobs');
      const list = res.data?.data || res.data || [];
      setJobs(list);
      if (list.length > 0 && !selectedJobId) {
        setSelectedJobId(list[0]._id);
      } else if (list.length === 0) {
        setLoading(false);
      }
    } catch (err) {
      setError('Failed to load jobs');
      setLoading(false);
    }
  };

  const fetchApplications = async () => {
    if (!selectedJobId) return;
    try {
      setLoading(true);
      setError('');
      const res = await api.get(`/company/jobs/${selectedJobId}/applications`, {
        params: { stage, page, limit: 20 }
      });
      if (res.data.success) {
        setApplications(res.data.data.applications || []);
        setPagination(res.data.data.pagination || { page: 1, totalPages: 1, total: 0 });
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs();
  }, []);

  useEffect(() => {
    if (selectedJobId) {
      fetchApplications();
    }
  }, [selectedJobId, stage, page]);

  const handleTransition = async (app, nextStatus) => {
    if (nextStatus === 'rejected' && !decisionReason.trim()) {
      showNotification('Please enter a reason before rejecting an applicant.', 'error');
      return;
    }
    try {
      setActionLoading(true);
      const res = await api.put(`/company/applications/${app._id}/status`, {
        status: nextStatus,
        reason: decisionReason,
        studentMessage,
        internalNote,
        version: app.version || 1
      });
      if (res.data.success) {
        showNotification(`Status updated to ${APPLICATION_STATUS_LABELS[nextStatus]}`, 'success');
        setDecisionReason('');
        setStudentMessage('');
        setInternalNote('');
        setActiveApp(res.data.data);
        fetchApplications();
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to update status';
      showNotification(msg, 'error');
      if (err.response?.status === 409) {
        fetchApplications();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveInternalNote = async (app) => {
    if (!internalNote.trim()) return;
    try {
      setActionLoading(true);
      const res = await api.put(`/company/applications/${app._id}/status`, {
        internalNote
      });
      if (res.data.success) {
        showNotification('Private note saved (not visible to student or officer)', 'success');
        setInternalNote('');
        setActiveApp(res.data.data);
        fetchApplications();
      }
    } catch (err) {
      showNotification(err.response?.data?.message || 'Failed to save note', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const openSlotModal = (app) => {
    const defaultStart = new Date(Date.now() + 25 * 60 * 60 * 1000);
    const localIso = new Date(defaultStart.getTime() - defaultStart.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setSlotForm((prev) => ({ ...prev, startAt: localIso }));
    setSlotModalApp(app);
  };

  const handleBookSlot = async (e) => {
    e.preventDefault();
    if (!slotModalApp) return;
    try {
      setActionLoading(true);
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
      const res = await api.post(`/company/applications/${slotModalApp._id}/interview`, {
        ...slotForm,
        startAt: new Date(slotForm.startAt).toISOString(),
        timezone,
        version: slotModalApp.version || 1
      });
      if (res.data.success) {
        showNotification('Interview slot booked and timeline updated!', 'success');
        setSlotModalApp(null);
        setActiveApp(res.data.data.application);
        fetchApplications();
      }
    } catch (err) {
      showNotification(err.response?.data?.message || 'Failed to book interview slot', 'error');
      if (err.response?.status === 409) {
        fetchApplications();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleCompleteRound = async (roundId) => {
    try {
      setActionLoading(true);
      const res = await api.put(`/applications/interviews/${roundId}/status`, {
        status: 'completed',
        qualified: true
      });
      if (res.data.success) {
        showNotification('Interview round marked completed', 'success');
        fetchApplications();
        setActiveApp(null);
      }
    } catch (err) {
      showNotification(err.response?.data?.message || 'Failed to complete round', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <BackButton to="/company" className="text-white hover:bg-white/10" />

        <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-5 sm:p-6 text-white space-y-4">
          <div className="flex items-center gap-3">
            <UserGroupIcon className="w-8 h-8 text-purple-300" />
            <div>
              <h1 className="text-2xl font-bold">Recruiter Workspace</h1>
              <p className="text-sm text-purple-200">
                Review oldest pending applicants first, inspect resume evidence, record decisions, and book interview slots.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-purple-200 mb-1">Job Drive</label>
              <select
                value={selectedJobId}
                onChange={(e) => {
                  setSelectedJobId(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl bg-slate-800 border border-white/20 p-2.5 text-sm text-white"
              >
                {jobs.map((j) => (
                  <option key={j._id} value={j._id}>
                    {j.jobDetails?.title} ({j.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-purple-200 mb-1">Stage Filter</label>
              <select
                value={stage}
                onChange={(e) => {
                  setStage(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl bg-slate-800 border border-white/20 p-2.5 text-sm text-white"
              >
                <option value="all">All Stages</option>
                {Object.entries(APPLICATION_STATUS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loading && (
          <div className="bg-white/10 border border-white/20 rounded-2xl p-10 text-center text-white">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-400 mx-auto mb-3" />
            <p className="text-sm">Loading applicants...</p>
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-900/40 border border-red-400 rounded-2xl p-5 text-red-100 flex justify-between items-center">
            <span>{error}</span>
            <button
              type="button"
              onClick={fetchApplications}
              className="px-4 py-2 rounded-xl bg-red-600 text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && applications.length === 0 && (
          <div className="bg-white/10 border border-white/20 rounded-2xl p-8 text-center text-purple-200 text-sm">
            No applications in this stage yet.
          </div>
        )}

        {!loading && !error && applications.length > 0 && (
          <div className="space-y-4">
            {applications.map((app) => {
              const student = app.studentId;
              const name = `${student?.personalInfo?.firstName || 'Student'} ${student?.personalInfo?.lastName || ''}`.trim();
              const activeRound = (app.interviewRounds || []).find(
                (r) => r.result?.status === 'scheduled'
              );

              return (
                <article
                  key={app._id}
                  className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-5 text-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold">{name}</h2>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/30 border border-purple-300">
                        {APPLICATION_STATUS_LABELS[app.status] || app.status}
                      </span>
                      <span className="text-xs font-mono bg-white/10 px-2 py-0.5 rounded">
                        {app.receiptId}
                      </span>
                    </div>
                    <div className="text-xs text-purple-200 flex flex-wrap gap-3">
                      <span>Roll: {student?.personalInfo?.rollNumber}</span>
                      <span>Branch: {student?.personalInfo?.branch}</span>
                      <span>Batch: {student?.personalInfo?.batch}</span>
                      <span>CGPA: {student?.academics?.cgpa}</span>
                      <span>Skill Evidence: {app.skillEvidenceSummary?.label || 'No skills specified'}</span>
                    </div>
                    {activeRound && (
                      <div className="text-xs text-emerald-200 inline-flex items-center gap-1 pt-1">
                        <CalendarIcon className="w-4 h-4" />
                        <span>
                          Slot: {new Date(activeRound.schedule?.startAt).toLocaleString()} ({activeRound.schedule?.interviewer})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveApp(app)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold"
                    >
                      <DocumentMagnifyingGlassIcon className="w-4 h-4" />
                      Review &amp; Decide
                    </button>
                    {['shortlisted', 'interview_scheduled', 'interview_completed'].includes(app.status) && (
                      <button
                        type="button"
                        onClick={() => openSlotModal(app)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold"
                      >
                        <CalendarIcon className="w-4 h-4" />
                        {app.status === 'interview_scheduled' ? 'Reschedule Slot' : 'Book Interview Slot'}
                      </button>
                    )}
                    {activeRound && (
                      <button
                        type="button"
                        onClick={() => handleCompleteRound(activeRound._id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold"
                      >
                        <CheckCircleIcon className="w-4 h-4" />
                        Mark Round Completed
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            {pagination.totalPages > 1 && (
              <div className="flex justify-center items-center gap-3 text-white text-sm">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 disabled:opacity-40"
                >
                  Previous
                </button>
                <span>
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                </span>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Review Evidence & Decision Modal */}
      {activeApp && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/20 rounded-2xl max-w-2xl w-full p-6 text-white space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold">
                  {activeApp.studentId?.personalInfo?.firstName} {activeApp.studentId?.personalInfo?.lastName}
                </h3>
                <p className="text-xs text-purple-200">
                  Receipt: {activeApp.receiptId} · Current State: {APPLICATION_STATUS_LABELS[activeApp.status]} (v{activeApp.version || 1})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveApp(null)}
                className="text-xs text-gray-300 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase text-purple-300">
                Resume Skill Evidence ({activeApp.skillEvidenceSummary?.label || 'No skills specified'})
              </h4>
              {(activeApp.skillEvidence || []).map((item) => (
                <div key={item.skill} className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-xs">
                  <div className="flex justify-between font-semibold">
                    <span>{item.skill}</span>
                    <span className="capitalize text-purple-200">{item.status}</span>
                  </div>
                  {item.sentence && (
                    <p className="text-blue-100 italic mt-1">
                      &ldquo;{item.sentence}&rdquo; {item.sourcePage ? `(page ${item.sourcePage})` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <h4 className="text-xs font-semibold uppercase text-amber-300">
                Private Recruiter Notes (Hidden from Student &amp; Officer)
              </h4>
              {(activeApp.internalNotes || []).map((n, i) => (
                <div key={i} className="text-xs bg-amber-950/30 border border-amber-500/30 rounded-lg p-2">
                  {n.note}
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder="Add a private note..."
                  className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => handleSaveInternalNote(activeApp)}
                  disabled={actionLoading}
                  className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-xs font-semibold"
                >
                  Save Note
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <h4 className="text-xs font-semibold uppercase text-purple-300">Record Decision</h4>
              <input
                type="text"
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder="Reason (required when rejecting)"
                className="w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={studentMessage}
                onChange={(e) => setStudentMessage(e.target.value)}
                placeholder="Optional plain-language update for student"
                className="w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-xs text-white"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                {activeApp.status === 'applied' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleTransition(activeApp, 'under_review')}
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold"
                  >
                    Start Review
                  </button>
                )}
                {['applied', 'under_review'].includes(activeApp.status) && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleTransition(activeApp, 'shortlisted')}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold"
                  >
                    Shortlist
                  </button>
                )}
                {activeApp.status === 'interview_completed' && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleTransition(activeApp, 'selected')}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold"
                  >
                    Select Candidate
                  </button>
                )}
                {!['selected', 'rejected', 'withdrawn'].includes(activeApp.status) && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleTransition(activeApp, 'rejected')}
                    className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-semibold"
                  >
                    Reject
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Book / Reschedule Interview Slot Modal */}
      {slotModalApp && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleBookSlot}
            className="bg-slate-900 border border-white/20 rounded-2xl max-w-md w-full p-6 text-white space-y-4"
          >
            <h3 className="text-lg font-bold">Book Interview Slot</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-purple-200 mb-1">Round Name</label>
                <input
                  type="text"
                  required
                  value={slotForm.roundName}
                  onChange={(e) => setSlotForm({ ...slotForm, roundName: e.target.value })}
                  className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-purple-200 mb-1">Start Date &amp; Time (Local)</label>
                <input
                  type="datetime-local"
                  required
                  value={slotForm.startAt}
                  onChange={(e) => setSlotForm({ ...slotForm, startAt: e.target.value })}
                  className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-purple-200 mb-1">Duration (mins)</label>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    required
                    value={slotForm.duration}
                    onChange={(e) => setSlotForm({ ...slotForm, duration: e.target.value })}
                    className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-purple-200 mb-1">Interviewer</label>
                  <input
                    type="text"
                    required
                    value={slotForm.interviewer}
                    onChange={(e) => setSlotForm({ ...slotForm, interviewer: e.target.value })}
                    className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-purple-200 mb-1">Meeting Link (or Venue)</label>
                <input
                  type="text"
                  value={slotForm.meetingLink}
                  onChange={(e) => setSlotForm({ ...slotForm, meetingLink: e.target.value })}
                  placeholder="https://meet.google.com/..."
                  className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSlotModalApp(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-semibold"
              >
                {actionLoading ? 'Booking...' : 'Confirm Slot'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Applications;
