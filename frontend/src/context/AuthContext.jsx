import { createContext, useContext, useState, useEffect } from 'react';
import api from '../api/axios';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [guestDemo, setGuestDemo] = useState(() => {
    try {
      const saved = localStorage.getItem('guestDemoSession');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      fetchUserProfile();
    } else {
      setLoading(false);
    }
  }, []);

  const fetchUserProfile = async () => {
    try {
      const response = await api.get('/auth/profile');
      if (response.data.success) {
        setUser(response.data.data.user);
      }
    } catch (error) {
      console.error('Failed to fetch user profile:', error);
      logout();
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password });

      if (response.data.success) {
        const { user, token } = response.data.data;

        localStorage.removeItem('guestDemoSession');
        setGuestDemo(null);
        localStorage.setItem('token', token);
        api.defaults.headers.common['Authorization'] = `Bearer ${token}`;

        setUser(user);
        return { success: true, user };
      }
    } catch (error) {
      const message = error.response?.data?.message || 'Login failed';
      return { success: false, message };
    }
  };

  const register = async (userData) => {
    try {
      const response = await api.post('/auth/register', userData);

      if (response.data.success) {
        const { user, token } = response.data.data;

        localStorage.removeItem('guestDemoSession');
        setGuestDemo(null);
        localStorage.setItem('token', token);
        api.defaults.headers.common['Authorization'] = `Bearer ${token}`;

        setUser(user);
        return { success: true, user };
      }
    } catch (error) {
      const message = error.response?.data?.message || 'Registration failed';
      return { success: false, message };
    }
  };

  const startGuestDemo = async () => {
    try {
      const response = await api.post('/demo/session');
      if (response.data.success) {
        const sessionData = response.data.data;
        const studentRole = sessionData.roles.student;
        localStorage.setItem('guestDemoSession', JSON.stringify(sessionData));
        localStorage.setItem('token', studentRole.token);
        api.defaults.headers.common['Authorization'] = `Bearer ${studentRole.token}`;
        setGuestDemo(sessionData);
        setUser(studentRole.user);
        return { success: true, user: studentRole.user, session: sessionData };
      }
      return { success: false, message: 'Could not start demo session' };
    } catch (error) {
      return { success: false, message: error.response?.data?.message || 'Failed to start demo' };
    }
  };

  const switchGuestRole = (role) => {
    if (!guestDemo?.roles?.[role]) return null;
    const target = guestDemo.roles[role];
    localStorage.setItem('token', target.token);
    api.defaults.headers.common['Authorization'] = `Bearer ${target.token}`;
    setUser(target.user);
    return target.user;
  };

  const resetGuestDemo = async () => {
    if (!guestDemo?.guestSessionId) return { success: false };
    try {
      const response = await api.post('/demo/reset', {
        guestSessionId: guestDemo.guestSessionId
      });
      if (response.data.success) {
        const sessionData = response.data.data;
        const studentRole = sessionData.roles.student;
        localStorage.setItem('guestDemoSession', JSON.stringify(sessionData));
        localStorage.setItem('token', studentRole.token);
        api.defaults.headers.common['Authorization'] = `Bearer ${studentRole.token}`;
        setGuestDemo(sessionData);
        setUser(studentRole.user);
        return { success: true, user: studentRole.user };
      }
      return { success: false };
    } catch {
      return { success: false };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('guestDemoSession');
    delete api.defaults.headers.common['Authorization'];
    setGuestDemo(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        guestDemo,
        login,
        register,
        startGuestDemo,
        switchGuestRole,
        resetGuestDemo,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
