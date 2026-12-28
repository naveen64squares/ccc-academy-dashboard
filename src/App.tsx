import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AcademyDataProvider } from './context/AcademyDataContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { canAccess, type NavSectionKey } from './lib/rbac';
import { AttendancePage } from './pages/AttendancePage';
import { BatchesPage } from './pages/BatchesPage';
import { CoachesPage } from './pages/CoachesPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomeworkPage } from './pages/HomeworkPage';
import { LeadsPage } from './pages/LeadsPage';
import { LoginPage } from './pages/LoginPage';
import { PawnBatchStudentsPage } from './pages/PawnBatchStudentsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudentsPage } from './pages/StudentsPage';
import { TrainingPage } from './pages/TrainingPage';

function ProtectedRoute({
  permission,
  children,
}: {
  permission?: NavSectionKey;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f6f9]">
        <div className="text-sm font-medium text-slate-500">Loading academy workspace…</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (permission && !canAccess(user.role, permission)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route
          index
          element={
            <ProtectedRoute permission="dashboard">
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="students"
          element={
            <ProtectedRoute permission="students">
              <StudentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="pawn-batches"
          element={
            <ProtectedRoute permission="pawn-batches">
              <PawnBatchStudentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="coaches"
          element={
            <ProtectedRoute permission="coaches">
              <CoachesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="batches"
          element={
            <ProtectedRoute permission="batches">
              <BatchesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="attendance"
          element={
            <ProtectedRoute permission="attendance">
              <AttendancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="payments"
          element={
            <ProtectedRoute permission="payments">
              <PaymentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="homework"
          element={
            <ProtectedRoute permission="homework">
              <HomeworkPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="training"
          element={
            <ProtectedRoute permission="training">
              <TrainingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="leads"
          element={
            <ProtectedRoute permission="leads">
              <LeadsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="settings"
          element={
            <ProtectedRoute permission="settings">
              <SettingsPage />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AcademyDataProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AcademyDataProvider>
    </AuthProvider>
  );
}
