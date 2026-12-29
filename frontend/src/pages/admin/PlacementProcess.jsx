import { useState, useEffect } from 'react';
import api from '../../api/axios';
import BackButton from '../../components/common/BackButton';
import { CalendarIcon, BuildingOfficeIcon, CheckCircleIcon, ClockIcon } from '@heroicons/react/24/outline';

const PlacementProcess = () => {
  const [jobs, setJobs] = useState([]);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDriveData = async () => {
    try {
      setLoading(true);
      setError('');
      const [jobsRes, dashRes] = await Promise.all([
        api.get('/admin/jobs'),
        api.get('/admin/dashboard')
      ]);
      if (jobsRes.data.success) {
        setJobs(jobsRes.data.data || []);
      }
      if (dashRes.data.success) {
        setOverview(dashRes.data.data?.overview || null);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load placement drive data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDriveData();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <BackButton to="/admin" className="text-white hover:bg-white/10" />

        <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-6 text-white">
          <h1 className="text-2xl font-bold">Placement Drive Process</h1>
          <p className="text-sm text-blue-200 mt-1">
            Monitor active job drives, employer verification, interview rounds, and rule versions.
          </p>
          {overview && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs">
              <div className="bg-white/10 rounded-xl p-3">
                <div className="text-blue-200">Total Jobs</div>
                <div className="text-xl font-bold mt-1">{overview.totalJobs}</div>
              </div>
              <div className="bg-white/10 rounded-xl p-3">
                <div className="text-blue-200">Applications</div>
                <div className="text-xl font-bold mt-1">{overview.totalApplications}</div>
              </div>
              <div className="bg-white/10 rounded-xl p-3">
                <div className="text-blue-200">Interviews Scheduled</div>
                <div className="text-xl font-bold mt-1">{overview.interviewsScheduled}</div>
              </div>
              <div className="bg-white/10 rounded-xl p-3">
                <div className="text-blue-200">Selected Students</div>
                <div className="text-xl font-bold mt-1">{overview.uniqueSelectedStudents}</div>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="bg-red-900/40 border border-red-400 rounded-2xl p-4 text-red-100 flex justify-between items-center">
            <span>{error}</span>
            <button
              type="button"
              onClick={fetchDriveData}
              className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        <div className="space-y-4">
          {jobs.length === 0 ? (
            <div className="bg-white/10 border border-white/20 rounded-2xl p-8 text-center text-blue-200 text-sm">
              No placement drives created yet.
            </div>
          ) : (
            jobs.map((job) => (
              <div
                key={job._id}
                className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-5 text-white space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">{job.jobDetails?.title}</h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-blue-200 mt-1">
                      <span className="inline-flex items-center gap-1">
                        <BuildingOfficeIcon className="w-4 h-4" />
                        {job.companyId?.companyInfo?.name || 'Company'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarIcon className="w-4 h-4" />
                        Deadline: {new Date(job.applicationDeadline).toLocaleDateString()}
                      </span>
                      <span>Rule v{job.ruleVersion || 1}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                        job.companyId?.isVerified
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400'
                      }`}
                    >
                      {job.companyId?.isVerified ? (
                        <CheckCircleIcon className="w-3.5 h-3.5" />
                      ) : (
                        <ClockIcon className="w-3.5 h-3.5" />
                      )}
                      {job.companyId?.isVerified ? 'Verified Employer' : 'Pending Verification'}
                    </span>
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white/10 capitalize">
                      {job.status}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default PlacementProcess;
