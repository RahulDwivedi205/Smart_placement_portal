import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import BackButton from '../../components/common/BackButton';
import { useNotification } from '../../context/NotificationContext';
import { APPLICATION_STATUS_LABELS } from '../../constants';
import {
  UserGroupIcon,
  BuildingOfficeIcon,
  BriefcaseIcon,
  DocumentTextIcon,
  ArrowDownTrayIcon,
  ExclamationTriangleIcon
} from '@heroicons/react/24/outline';

const AdminDashboard = () => {
  const [dashboardData, setDashboardData] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [corrections, setCorrections] = useState([]);
  const [filters, setFilters] = useState({ jobId: '', batch: '', stage: 'all' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const { showNotification } = useNotification();

  const fetchAll = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (filters.jobId) params.jobId = filters.jobId;
      if (filters.batch) params.batch = filters.batch;
      if (filters.stage && filters.stage !== 'all') params.stage = filters.stage;

      const [dashRes, jobsRes, corrRes] = await Promise.all([
        api.get('/admin/dashboard', { params }),
        api.get('/admin/jobs').catch(() => ({ data: { data: [] } })),
        api.get('/admin/eligibility-corrections').catch(() => ({ data: { data: [] } }))
      ]);

      if (dashRes.data.success) {
        setDashboardData(dashRes.data.data);
      } else {
        setError(dashRes.data.message || 'Failed to load dashboard');
      }
      setJobs(jobsRes.data?.data || []);
      setCorrections(corrRes.data?.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [filters.jobId, filters.batch, filters.stage]);

  const handleExportCsv = async () => {
    try {
      const res = await api.get('/admin/export', {
        params: { ...filters, format: 'csv' },
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'placement-drive-export.csv';
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      showNotification('Failed to export CSV', 'error');
    }
  };

  const handleReviewCorrection = async (id, status) => {
    try {
      const res = await api.put(`/admin/eligibility-corrections/${id}`, { status });
      if (res.data.success) {
        showNotification(`Correction request ${status}`, 'success');
        fetchAll();
      }
    } catch {
      showNotification('Failed to update correction request', 'error');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-900 p-6 text-white">
        <div className="bg-red-900/40 border border-red-400 rounded-2xl p-6 flex justify-between items-center">
          <span>{error}</span>
          <button type="button" onClick={fetchAll} className="px-4 py-2 bg-red-600 rounded-xl text-sm">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { overview, branchStats = [], flaggedJobs = [], recentApplications = [] } = dashboardData;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <BackButton to="/admin" className="text-white hover:bg-white/10" />

        <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-6 text-white space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold">Placement Office Dashboard</h1>
              <p className="text-sm text-blue-200">
                Single source of truth for drive reconciliation, company verification, and exports.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/admin/companies"
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-semibold"
              >
                Verify Companies
              </Link>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-semibold"
              >
                <ArrowDownTrayIcon className="w-4 h-4" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              aria-label="Filter by job"
              value={filters.jobId}
              onChange={(e) => setFilters({ ...filters, jobId: e.target.value })}
              className="rounded-xl bg-slate-800 border border-white/20 p-2.5 text-sm text-white"
            >
              <option value="">All Jobs</option>
              {jobs.map((j) => (
                <option key={j._id} value={j._id}>
                  {j.jobDetails?.title}
                </option>
              ))}
            </select>
            <input
              type="number"
              placeholder="Filter by batch (e.g. 2028)"
              value={filters.batch}
              onChange={(e) => setFilters({ ...filters, batch: e.target.value })}
              className="rounded-xl bg-white/10 border border-white/20 p-2.5 text-sm text-white placeholder-blue-200"
            />
            <select
              aria-label="Filter by stage"
              value={filters.stage}
              onChange={(e) => setFilters({ ...filters, stage: e.target.value })}
              className="rounded-xl bg-slate-800 border border-white/20 p-2.5 text-sm text-white"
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

        {/* Counts with explicit denominators */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-white">
          <div className="bg-white/10 border border-white/20 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-blue-200 text-xs">
              <UserGroupIcon className="w-4 h-4" />
              <span>Unique Selected Students</span>
            </div>
            <div className="text-2xl font-bold mt-2">
              {overview.uniqueSelectedStudents} / {overview.totalStudents}
            </div>
            <div className="text-xs text-blue-200 mt-1">
              Placement rate: {overview.placementPercentage}%
            </div>
          </div>

          <div className="bg-white/10 border border-white/20 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-blue-200 text-xs">
              <DocumentTextIcon className="w-4 h-4" />
              <span>Selected Applications</span>
            </div>
            <div className="text-2xl font-bold mt-2">
              {overview.selectedApplications} / {overview.totalApplications}
            </div>
            <div className="text-xs text-blue-200 mt-1">
              Interviews scheduled: {overview.interviewsScheduled}
            </div>
          </div>

          <div className="bg-white/10 border border-white/20 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-blue-200 text-xs">
              <BuildingOfficeIcon className="w-4 h-4" />
              <span>Companies &amp; Jobs</span>
            </div>
            <div className="text-2xl font-bold mt-2">
              {overview.totalCompanies} / {overview.totalJobs}
            </div>
            <div className="text-xs text-blue-200 mt-1">Companies / Active &amp; Draft Jobs</div>
          </div>

          <div className="bg-white/10 border border-white/20 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-blue-200 text-xs">
              <BriefcaseIcon className="w-4 h-4" />
              <span>Pending Corrections</span>
            </div>
            <div className="text-2xl font-bold mt-2">{overview.pendingCorrections || 0}</div>
            <div className="text-xs text-blue-200 mt-1">Student eligibility requests</div>
          </div>
        </div>

        {flaggedJobs.length > 0 && (
          <div className="bg-amber-900/40 border border-amber-400 rounded-2xl p-4 text-amber-100 text-sm flex items-start gap-2">
            <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Rule Change Flagged: </span>
              {flaggedJobs.map((j) => `${j.jobDetails?.title} (v${j.ruleVersion})`).join(', ')} — existing applications retain their original rule snapshot.
            </div>
          </div>
        )}

        {corrections.filter((c) => c.status === 'pending').length > 0 && (
          <div className="bg-white/10 border border-white/20 rounded-2xl p-5 text-white space-y-3">
            <h2 className="font-bold text-base">Pending Eligibility Correction Requests</h2>
            {corrections
              .filter((c) => c.status === 'pending')
              .map((c) => (
                <div
                  key={c._id}
                  className="bg-black/20 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold">
                      {c.studentId?.personalInfo?.firstName} {c.studentId?.personalInfo?.lastName}
                    </span>{' '}
                    requested <span className="font-mono">{c.field}</span>: {c.currentValue || '—'} →{' '}
                    <span className="font-semibold">{c.requestedValue}</span> ({c.reason})
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleReviewCorrection(c._id, 'approved')}
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-semibold"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewCorrection(c._id, 'rejected')}
                      className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Drill-down table */}
        <div className="bg-white/10 border border-white/20 rounded-2xl p-5 text-white overflow-x-auto">
          <h2 className="font-bold text-base mb-3">Application Records (Reconciled)</h2>
          {recentApplications.length === 0 ? (
            <p className="text-xs text-blue-200">No applications match the current filters.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/20 text-blue-200">
                  <th className="py-2 pr-3">Receipt</th>
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">Job</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Applied</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {recentApplications.map((app) => (
                  <tr key={app._id}>
                    <td className="py-2 pr-3 font-mono">{app.receiptId}</td>
                    <td className="py-2 pr-3">
                      {app.studentId?.personalInfo?.firstName} {app.studentId?.personalInfo?.lastName}
                    </td>
                    <td className="py-2 pr-3">{app.jobId?.jobDetails?.title}</td>
                    <td className="py-2 pr-3 font-semibold">
                      {APPLICATION_STATUS_LABELS[app.status] || app.status}
                    </td>
                    <td className="py-2 pr-3">
                      {app.appliedAt ? new Date(app.appliedAt).toLocaleDateString() : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
