import { useState, useEffect } from 'react';
import api from '../../api/axios';
import BackButton from '../../components/common/BackButton';
import { useNotification } from '../../context/NotificationContext';
import { APPLICATION_STATUS_LABELS } from '../../constants';
import {
  ClockIcon,
  CalendarIcon,
  BuildingOfficeIcon,
  DocumentTextIcon
} from '@heroicons/react/24/outline';

const FINAL_STATES = ['selected', 'rejected', 'withdrawn'];

const NEXT_STEP_COPY = {
  applied: 'Waiting for recruiter to start review. You may withdraw if needed.',
  under_review: 'Recruiter is reviewing your profile and skill evidence.',
  shortlisted: 'You are shortlisted! Watch for an interview slot invitation.',
  interview_scheduled: 'Attend your scheduled interview at the time shown below.',
  interview_completed: 'Recruiter will record a decision or schedule another round.',
  selected: 'Congratulations! You have been selected for this role.',
  rejected: 'This application is closed.',
  withdrawn: 'You withdrew this application.'
};

const Applications = () => {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const { showNotification } = useNotification();

  const fetchApplications = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await api.get('/student/applications');
      if (response.data.success) {
        setApplications(response.data.data || []);
      } else {
        setError(response.data.message || 'Failed to load applications');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApplications();
  }, []);

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!withdrawTarget || withdrawing) return;
    try {
      setWithdrawing(true);
      const res = await api.post(`/student/applications/${withdrawTarget._id}/withdraw`, {
        reason: withdrawReason || 'Withdrawn by student'
      });
      if (res.data.success) {
        showNotification('Application withdrawn and active slots cancelled.', 'info');
        setWithdrawTarget(null);
        setWithdrawReason('');
        fetchApplications();
      }
    } catch (err) {
      showNotification(err.response?.data?.message || 'Failed to withdraw application', 'error');
    } finally {
      setWithdrawing(false);
    }
  };

  const statusBadgeClass = (status) => {
    switch (status) {
      case 'selected':
        return 'bg-emerald-500/20 text-emerald-200 border-emerald-400';
      case 'interview_scheduled':
      case 'shortlisted':
        return 'bg-blue-500/20 text-blue-200 border-blue-400';
      case 'rejected':
        return 'bg-red-500/20 text-red-200 border-red-400';
      case 'withdrawn':
        return 'bg-gray-500/20 text-gray-200 border-gray-400';
      default:
        return 'bg-amber-500/20 text-amber-200 border-amber-400';
    }
  };

  const filteredApplications = applications.filter((app) =>
    filter === 'all' ? true : app.status === filter
  );

  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <BackButton to="/student" className="text-white hover:bg-white/10" />

        <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-6 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <DocumentTextIcon className="h-8 w-8 text-blue-300 shrink-0" />
            <div>
              <h1 className="text-2xl font-bold">My Applications</h1>
              <p className="text-sm text-blue-200">
                Track receipts, shared timeline events, and interview slots in your local time ({localZone}).
              </p>
            </div>
          </div>
          <select
            aria-label="Filter applications by status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-xl bg-slate-800 border border-white/20 px-3 py-2 text-sm text-white"
          >
            <option value="all">All ({applications.length})</option>
            {Object.entries(APPLICATION_STATUS_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label} ({applications.filter((a) => a.status === key).length})
              </option>
            ))}
          </select>
        </div>

        {loading && (
          <div className="bg-white/10 border border-white/20 rounded-2xl p-10 text-center text-white">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-400 mx-auto mb-3" />
            <p className="text-sm">Loading your applications...</p>
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-900/40 border border-red-400 rounded-2xl p-6 text-red-100 flex justify-between items-center">
            <span>{error}</span>
            <button
              type="button"
              onClick={fetchApplications}
              className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && filteredApplications.length === 0 && (
          <div className="bg-white/10 border border-white/20 rounded-2xl p-8 text-center text-white">
            <p className="text-sm text-blue-200">No applications found for this filter.</p>
          </div>
        )}

        {!loading && !error && filteredApplications.length > 0 && (
          <div className="space-y-5">
            {filteredApplications.map((app) => {
              const activeRounds = (app.interviewRounds || []).filter(
                (r) => r.result?.status !== 'cancelled'
              );
              const latestRound = activeRounds[activeRounds.length - 1];

              return (
                <article
                  key={app._id}
                  className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-5 sm:p-6 text-white space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold">
                          {app.jobId?.jobDetails?.title || 'Job Role'}
                        </h2>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeClass(
                            app.status
                          )}`}
                        >
                          {APPLICATION_STATUS_LABELS[app.status] || app.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-blue-200 mt-1">
                        <span className="inline-flex items-center gap-1">
                          <BuildingOfficeIcon className="w-4 h-4" />
                          {app.companyId?.companyInfo?.name || 'Company'}
                        </span>
                        <span className="font-mono bg-white/10 px-2 py-0.5 rounded">
                          Receipt: {app.receiptId || app._id.slice(-8)}
                        </span>
                        <span>Skills: {app.skillEvidenceSummary?.label || 'No skills specified'}</span>
                      </div>
                    </div>

                    {!FINAL_STATES.includes(app.status) && (
                      <button
                        type="button"
                        onClick={() => setWithdrawTarget(app)}
                        className="px-3.5 py-1.5 rounded-xl bg-red-600/80 hover:bg-red-600 text-white text-xs font-semibold self-start"
                      >
                        Withdraw Application
                      </button>
                    )}
                  </div>

                  <div className="bg-blue-950/50 border border-blue-400/30 rounded-xl p-3 text-xs text-blue-100">
                    <span className="font-semibold">Next Step: </span>
                    {NEXT_STEP_COPY[app.status] || 'Check timeline for updates.'}
                  </div>

                  {latestRound && (
                    <div className="bg-emerald-950/40 border border-emerald-400/40 rounded-xl p-3.5 text-xs space-y-1">
                      <div className="font-semibold text-emerald-200 flex items-center gap-1.5">
                        <CalendarIcon className="w-4 h-4" />
                        <span>
                          {latestRound.roundDetails?.roundName || 'Interview'} —{' '}
                          {latestRound.schedule?.startAt
                            ? `${new Date(latestRound.schedule.startAt).toLocaleString()} (${localZone})`
                            : 'Scheduled'}
                        </span>
                      </div>
                      <div className="text-emerald-100">
                        Interviewer: {latestRound.schedule?.interviewer || 'TBD'} ·{' '}
                        {latestRound.schedule?.meetingLink ? (
                          <a
                            href={latestRound.schedule.meetingLink}
                            target="_blank"
                            rel="noreferrer"
                            className="underline font-semibold"
                          >
                            Join Meeting Link
                          </a>
                        ) : (
                          `Venue: ${latestRound.schedule?.venue || 'Campus'}`
                        )}
                      </div>
                    </div>
                  )}

                  {/* Shared Timeline */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-200">
                      Application Timeline
                    </h3>
                    <ol className="space-y-2 border-l-2 border-blue-400/40 pl-3">
                      {(app.timeline || []).map((ev, idx) => (
                        <li key={ev._id || idx} className="text-xs space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-white">
                              {APPLICATION_STATUS_LABELS[ev.newState || ev.status] || ev.status}
                            </span>
                            <span className="text-blue-300 inline-flex items-center gap-1">
                              <ClockIcon className="w-3.5 h-3.5" />
                              {ev.date ? new Date(ev.date).toLocaleString() : ''}
                            </span>
                          </div>
                          <p className="text-blue-100">
                            {ev.studentMessage || ev.notes || ev.reason}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Withdraw Confirmation Modal */}
      {withdrawTarget && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleWithdraw}
            className="bg-slate-900 border border-white/20 rounded-2xl max-w-md w-full p-6 text-white space-y-4"
          >
            <h3 className="text-lg font-bold">Confirm Withdrawal</h3>
            <p className="text-xs text-blue-200">
              Withdrawing your application ({withdrawTarget.receiptId}) will cancel any active interview slot and stop future reminders. This cannot be undone by you.
            </p>
            <div>
              <label className="block text-xs text-blue-200 mb-1">Reason (optional)</label>
              <input
                type="text"
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
                placeholder="e.g., Accepted another offer"
                className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWithdrawTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm"
              >
                Keep Application
              </button>
              <button
                type="submit"
                disabled={withdrawing}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold"
              >
                {withdrawing ? 'Withdrawing...' : 'Confirm Withdraw'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Applications;
