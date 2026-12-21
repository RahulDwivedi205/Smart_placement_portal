import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import BackButton from '../../components/common/BackButton';
import { useNotification } from '../../context/NotificationContext';
import {
  MapPinIcon,
  CalendarIcon,
  BuildingOfficeIcon,
  AcademicCapIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
  DocumentMagnifyingGlassIcon
} from '@heroicons/react/24/outline';

const JobListings = () => {
  const [activeTab, setActiveTab] = useState('eligible'); // 'eligible' | 'browse'
  const [jobs, setJobs] = useState([]);
  const [appliedJobIds, setAppliedJobIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [evidenceModalJob, setEvidenceModalJob] = useState(null);
  const [confirmJob, setConfirmJob] = useState(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptInfo, setReceiptInfo] = useState(null);

  const [correctionJob, setCorrectionJob] = useState(null);
  const [correctionForm, setCorrectionForm] = useState({
    field: 'academics.cgpa',
    currentValue: '',
    requestedValue: '',
    reason: ''
  });
  const [sendingCorrection, setSendingCorrection] = useState(false);

  const { showNotification } = useNotification();

  const fetchJobs = async () => {
    try {
      setLoading(true);
      setError('');
      const endpoint =
        activeTab === 'eligible' ? '/student/jobs/eligible' : '/student/jobs/browse';
      const [jobsRes, appsRes] = await Promise.all([
        api.get(endpoint),
        api.get('/student/applications').catch(() => ({ data: { data: [] } }))
      ]);

      if (jobsRes.data.success) {
        setJobs(jobsRes.data.data || []);
      } else {
        setError(jobsRes.data.message || 'Failed to load jobs');
      }

      const apps = appsRes.data?.data || [];
      setAppliedJobIds(
        new Set(apps.map((a) => (a.jobId?._id || a.jobId)?.toString()).filter(Boolean))
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Network error while loading jobs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs();
  }, [activeTab]);

  const handleConfirmSubmit = async (e) => {
    e.preventDefault();
    if (!confirmJob || submitting) return;
    try {
      setSubmitting(true);
      const res = await api.post(`/student/jobs/${confirmJob._id}/apply`, {
        coverLetter
      });
      if (res.data.success) {
        const { receiptId, duplicate } = res.data.data;
        setReceiptInfo({
          receiptId,
          jobTitle: confirmJob.jobDetails?.title,
          duplicate
        });
        setAppliedJobIds((prev) => new Set([...prev, confirmJob._id]));
        setConfirmJob(null);
        setCoverLetter('');
        showNotification(
          duplicate
            ? `Existing application receipt: ${receiptId}`
            : `Application submitted! Receipt: ${receiptId}`,
          'success'
        );
      }
    } catch (err) {
      showNotification(
        err.response?.data?.message || 'Could not submit application. Your draft is preserved.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCorrectionSubmit = async (e) => {
    e.preventDefault();
    if (!correctionJob) return;
    try {
      setSendingCorrection(true);
      const res = await api.post('/student/eligibility-corrections', {
        jobId: correctionJob._id,
        ...correctionForm
      });
      if (res.data.success) {
        showNotification('Correction request sent to the placement officer', 'success');
        setCorrectionJob(null);
        setCorrectionForm({
          field: 'academics.cgpa',
          currentValue: '',
          requestedValue: '',
          reason: ''
        });
      }
    } catch (err) {
      showNotification(err.response?.data?.message || 'Failed to submit correction request', 'error');
    } finally {
      setSendingCorrection(false);
    }
  };

  const filteredJobs = jobs.filter((job) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      job.jobDetails?.title?.toLowerCase().includes(q) ||
      job.companyId?.companyInfo?.name?.toLowerCase().includes(q) ||
      job.jobDetails?.location?.toLowerCase().includes(q)
    );
  });

  const formatDeadline = (job) => {
    if (!job.applicationDeadline) return 'No deadline';
    const tz = job.deadlineTimezone || 'Asia/Kolkata';
    return `${new Date(job.applicationDeadline).toLocaleString('en-IN', {
      timeZone: tz,
      dateStyle: 'medium',
      timeStyle: 'short'
    })} (${tz})`;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <BackButton to="/student" className="text-white hover:bg-white/10" />

        <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-5 sm:p-6 text-white">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold">Campus Drive Jobs</h1>
              <p className="text-blue-100 text-sm mt-1">
                See exact academic rule checks and resume skill evidence before applying.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('eligible')}
                className={`px-4 py-2 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  activeTab === 'eligible'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/10 text-blue-100 hover:bg-white/20'
                }`}
              >
                Eligible Jobs
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className={`px-4 py-2 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                  activeTab === 'browse'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/10 text-blue-100 hover:bg-white/20'
                }`}
              >
                Browse All Active Jobs
              </button>
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="job-search" className="sr-only">
              Search jobs
            </label>
            <input
              id="job-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by role, company, or city..."
              className="w-full sm:max-w-md px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white placeholder-blue-200 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>
        </div>

        {receiptInfo && (
          <div className="bg-emerald-900/60 border border-emerald-400 text-emerald-100 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="font-semibold">
                Application Receipt: <span className="font-mono">{receiptInfo.receiptId}</span>
              </div>
              <div className="text-sm text-emerald-200">
                Role: {receiptInfo.jobTitle} — Status: Applied
              </div>
            </div>
            <Link
              to="/student/applications"
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold text-center"
            >
              View Timeline in My Applications
            </Link>
          </div>
        )}

        {loading && (
          <div className="bg-white/10 border border-white/20 rounded-2xl p-10 text-center text-white">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-400 mx-auto mb-3" />
            <p className="text-sm">Loading jobs and evaluating eligibility rules...</p>
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-900/40 border border-red-400 rounded-2xl p-6 text-red-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold">Could not load jobs</h2>
              <p className="text-sm opacity-90">{error}</p>
            </div>
            <button
              type="button"
              onClick={fetchJobs}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && filteredJobs.length === 0 && (
          <div className="bg-white/10 border border-white/20 rounded-2xl p-8 text-center text-white space-y-3">
            <AcademicCapIcon className="w-10 h-10 mx-auto text-blue-300" />
            <h2 className="text-lg font-semibold">
              {activeTab === 'eligible'
                ? 'You currently qualify for 0 active jobs'
                : 'No active jobs match your search'}
            </h2>
            <p className="text-sm text-blue-200 max-w-md mx-auto">
              {activeTab === 'eligible'
                ? 'Switch to "Browse All Active Jobs" to see why rules did not match or request a profile correction.'
                : 'Try clearing your search filter.'}
            </p>
            {activeTab === 'eligible' && (
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
              >
                Browse All Active Jobs
              </button>
            )}
          </div>
        )}

        {!loading && !error && filteredJobs.length > 0 && (
          <div className="grid grid-cols-1 gap-5">
            {filteredJobs.map((job) => {
              const evalData = job.eligibilityEvaluation || { eligible: true, ruleOutcomes: [], missingFields: [] };
              const evidence = job.skillEvidence || { label: 'No skills specified', items: [] };
              const alreadyApplied = appliedJobIds.has(job._id);

              return (
                <article
                  key={job._id}
                  className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-5 sm:p-6 text-white space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold">{job.jobDetails?.title}</h2>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            evalData.eligible
                              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400'
                              : 'bg-amber-500/20 text-amber-200 border-amber-400'
                          }`}
                        >
                          {evalData.eligible ? 'Eligible' : 'Not Eligible'}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-white/10 border border-white/20 capitalize">
                          {job.jobDetails?.workMode || 'onsite'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-sm text-blue-200 mt-1.5">
                        <span className="inline-flex items-center gap-1">
                          <BuildingOfficeIcon className="w-4 h-4" />
                          {job.companyId?.companyInfo?.name || 'Company'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPinIcon className="w-4 h-4" />
                          {job.jobDetails?.location}
                        </span>
                        <span>
                          {job.jobDetails?.type === 'internship' && job.package?.stipend
                            ? `₹${Number(job.package.stipend).toLocaleString('en-IN')}/month stipend`
                            : `₹${Number(job.package?.ctc || 0).toLocaleString('en-IN')} CTC`}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs text-blue-200 mt-1">
                        <CalendarIcon className="w-4 h-4" />
                        <span>Deadline: {formatDeadline(job)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      {alreadyApplied ? (
                        <Link
                          to="/student/applications"
                          className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
                        >
                          Applied · View Receipt
                        </Link>
                      ) : evalData.eligible ? (
                        <button
                          type="button"
                          onClick={() => setConfirmJob(job)}
                          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-400"
                        >
                          Apply Now
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCorrectionJob(job)}
                          className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                        >
                          Request Profile Correction
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Missing profile fields */}
                  {evalData.missingFields?.length > 0 && (
                    <div className="bg-amber-900/40 border border-amber-400/60 rounded-xl p-3 text-xs text-amber-100">
                      <span className="font-semibold">Missing profile fields: </span>
                      {evalData.missingFields.map((m) => m.label).join(', ')} —{' '}
                      <Link to="/student/profile" className="underline font-semibold">
                        Update profile
                      </Link>
                    </div>
                  )}

                  {/* Academic rules breakdown */}
                  {evalData.ruleOutcomes?.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {evalData.ruleOutcomes.map((r) => (
                        <div
                          key={r.rule}
                          className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                            r.passed
                              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-100'
                              : 'bg-red-950/40 border-red-500/40 text-red-100'
                          }`}
                        >
                          {r.passed ? (
                            <CheckCircleIcon className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                          ) : (
                            <XCircleIcon className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                          )}
                          <span>{r.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Skill Evidence summary */}
                  <div className="bg-black/20 border border-white/10 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="text-sm">
                      <span className="font-semibold text-blue-100">Resume Skill Evidence: </span>
                      <span className="font-mono font-bold text-white">{evidence.label}</span>
                      {evidence.items?.length > 0 && (
                        <span className="text-xs text-blue-200 ml-2">
                          ({evidence.items.map((i) => `${i.skill}: ${i.status}`).join(' · ')})
                        </span>
                      )}
                    </div>
                    {evidence.items?.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEvidenceModalJob(job)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 hover:text-white underline focus:outline-none"
                      >
                        <DocumentMagnifyingGlassIcon className="w-4 h-4" />
                        Inspect Source Passages
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Skill Evidence Source Passage Modal */}
      {evidenceModalJob && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/20 rounded-2xl max-w-lg w-full p-6 text-white space-y-4">
            <h3 className="text-lg font-bold">
              Skill Evidence — {evidenceModalJob.jobDetails?.title}
            </h3>
            <p className="text-xs text-blue-200">
              Summary: {evidenceModalJob.skillEvidence?.label}. Missing skill evidence never blocks your application.
            </p>
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {(evidenceModalJob.skillEvidence?.items || []).map((item) => (
                <div
                  key={item.skill}
                  className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{item.skill}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        item.status === 'matched' || item.status === 'confirmed'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : item.status === 'negated'
                          ? 'bg-amber-500/20 text-amber-200'
                          : 'bg-gray-500/20 text-gray-200'
                      }`}
                    >
                      {item.status === 'negated' ? 'Negation flagged' : item.status}
                    </span>
                  </div>
                  {item.sentence ? (
                    <p className="text-xs text-blue-100 italic">
                      &ldquo;{item.sentence}&rdquo;
                      {item.sourcePage ? ` (page ${item.sourcePage})` : ''}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-300">
                      No supporting passage found in sample resume.
                    </p>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setEvidenceModalJob(null)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-sm font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {confirmJob && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmSubmit}
            className="bg-slate-900 border border-white/20 rounded-2xl max-w-lg w-full p-6 text-white space-y-4"
          >
            <h3 className="text-lg font-bold">Confirm Application</h3>
            <div className="text-sm space-y-1 text-blue-100 bg-white/5 p-3 rounded-xl">
              <div>
                <span className="font-semibold text-white">Role:</span> {confirmJob.jobDetails?.title}
              </div>
              <div>
                <span className="font-semibold text-white">Deadline:</span> {formatDeadline(confirmJob)}
              </div>
              <div>
                <span className="font-semibold text-white">Skill Evidence:</span>{' '}
                {confirmJob.skillEvidence?.label || 'No skills specified'}
              </div>
            </div>
            <div>
              <label htmlFor="cover-letter" className="block text-xs font-medium text-blue-200 mb-1">
                Optional Note / Cover Letter
              </label>
              <textarea
                id="cover-letter"
                rows={3}
                value={coverLetter}
                onChange={(e) => setCoverLetter(e.target.value)}
                placeholder="Brief note for the recruiter..."
                className="w-full rounded-xl bg-white/10 border border-white/20 p-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmJob(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-sm font-semibold"
              >
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Eligibility Correction Request Modal */}
      {correctionJob && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCorrectionSubmit}
            className="bg-slate-900 border border-white/20 rounded-2xl max-w-lg w-full p-6 text-white space-y-4"
          >
            <h3 className="text-lg font-bold">Request Eligibility Correction</h3>
            <p className="text-xs text-blue-200">
              Send a correction request to the placement office for {correctionJob.jobDetails?.title}.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-blue-200 mb-1">Field</label>
                <select
                  value={correctionForm.field}
                  onChange={(e) => setCorrectionForm({ ...correctionForm, field: e.target.value })}
                  className="w-full rounded-xl bg-slate-800 border border-white/20 p-2.5 text-sm text-white"
                >
                  <option value="academics.cgpa">CGPA</option>
                  <option value="academics.backlogs">Backlogs</option>
                  <option value="personalInfo.batch">Graduation Year</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-blue-200 mb-1">Current Value</label>
                  <input
                    type="text"
                    value={correctionForm.currentValue}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, currentValue: e.target.value })
                    }
                    className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-blue-200 mb-1">Requested Value</label>
                  <input
                    type="text"
                    required
                    value={correctionForm.requestedValue}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, requestedValue: e.target.value })
                    }
                    className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-blue-200 mb-1">Reason</label>
                <textarea
                  required
                  rows={2}
                  value={correctionForm.reason}
                  onChange={(e) => setCorrectionForm({ ...correctionForm, reason: e.target.value })}
                  placeholder="e.g., Updated semester transcript published"
                  className="w-full rounded-xl bg-white/10 border border-white/20 p-2.5 text-sm text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectionJob(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingCorrection}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-sm font-semibold"
              >
                {sendingCorrection ? 'Sending...' : 'Submit Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default JobListings;
