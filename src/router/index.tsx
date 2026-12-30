import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router'
import type { ReactNode } from 'react'

import { AppErrorBoundary } from '../components/common/AppErrorBoundary'
import Sidebar from '../components/layout/Sidebar'
import OperationBanner from '../components/layout/OperationBanner'
import LibrarianPatrolAlert from '../components/notifications/LibrarianPatrolAlert'
import AccountList from '../pages/Account/AccountList'
import AccountDetail from '../pages/Account/AccountDetail'
import AccountProfile from '../pages/Account/AccountProfile'
import OperationsPage from '../features/operations/OperationsPage'
import RobotManagementPage from '../pages/robots/RobotManagementPage'
import Robot3DStudioPage from '../pages/robots/Robot3DStudioPage'
import AisleDetail from '../pages/aisles/AisleDetail'
import AisleList from '../pages/aisles/AisleList'
import FloorList from '../pages/floors/FloorList'
import FloorDetail from '../pages/floors/FloorDetail'
import ListMap from '../pages/maps/ListMap'
import CreateMap from '../pages/maps/CreateMap'
import RobotMapDetail from '../pages/maps/RobotMapDetail'
import ShelfDetail from '../pages/shelves/ShelfDetail'
import ShelfList from '../pages/shelves/ShelfList'
import BookList from '../pages/books/BookList'
import BookDetail from '../pages/books/BookDetail'
import CategoryList from '../pages/categories/CategoryList'
import CategoryDetail from '../pages/categories/CategoryDetail'
import BookItemDetail from '../pages/book-items/BookItemDetail'
import InventoryPage from '../pages/inventory/InventoryPage'
import InventoryResultsPage from '../pages/inventory/InventoryResultsPage'
import ReportsPage from '../pages/reports/ReportsPage'
import ReportDetailPage from '../pages/reports/ReportDetailPage'
import VisionInspectPage from '../pages/vision/VisionInspectPage'
import ShelfCameraTest from '../pages/camera/ShelfCameraTest'
import TaskCreate from '../pages/tasks/TaskCreate'
import TaskList from '../pages/tasks/TaskList'
import WorkflowCreate from '../pages/workflows/WorkflowCreate'
import WorkflowDetail from '../pages/workflows/WorkflowDetail'
import WorkflowList from '../pages/workflows/WorkflowList'
import ScheduleList from '../pages/workflows/ScheduleList'
import BookTransactionsHub from '../pages/book-transactions/BookTransactionsHub'
import ReceiptCreate from '../pages/book-transactions/ReceiptCreate'
import ReceiptDetail from '../pages/book-transactions/ReceiptDetail'
import IssueCreate from '../pages/book-transactions/IssueCreate'
import IssueDetail from '../pages/book-transactions/IssueDetail'
import Login from '../pages/auth/Login'
import {
  getAccessToken,
  getAuthSession,
  isAdminRole,
  isLibrarianRole,
} from '@/services/http/authTokens'

function PlaceholderPage({
  title,
}: {
  title: string
}) {
  return (
    <div className="min-h-screen bg-background p-8">
      <h1 className="text-2xl font-semibold">{title}</h1>

      <p className="mt-2 text-sm text-muted-foreground">
        Trang này sẽ được triển khai sau.
      </p>
    </div>
  )
}

function AppLayout() {
  const location = useLocation()

  if (!getAccessToken()) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />

      <main className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <OperationBanner />
        <LibrarianPatrolAlert />
        <div className="app-page-content min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          <AppErrorBoundary>
            <Outlet />
          </AppErrorBoundary>
        </div>
      </main>
    </div>
  )
}

function LoginRoute() {
  return <Login />
}

function RootRoute() {
  return <Navigate to={getAccessToken() ? '/operations' : '/login'} replace />
}

function AccountListRoute() {
  if (!isAdminRole(getAuthSession()?.role ?? null)) {
    return <Navigate to="/maps" replace />
  }
  return <AccountList />
}

function AccountDetailRoute() {
  if (!isAdminRole(getAuthSession()?.role ?? null)) {
    return <Navigate to="/profile" replace />
  }
  return <AccountDetail />
}

function LibrarianRestrictedRoute({ children }: { children: ReactNode }) {
  if (isLibrarianRole(getAuthSession()?.role ?? null)) {
    return <Navigate to="/operations" replace />
  }
  return children
}

function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/" element={<RootRoute />} />

        <Route element={<AppLayout />}>
          <Route path="/accounts" element={<AccountListRoute />} />
          <Route path="/accounts/:id" element={<AccountDetailRoute />} />
          <Route path="/profile" element={<AccountProfile />} />

          <Route
            path="/maps"
            element={<ListMap />}
          />

          <Route path="/libbot" element={<Navigate to="/operations" replace />} />

          <Route
            path="/maps/create"
            element={<CreateMap />}
          />

          <Route
            path="/maps/robot/:id"
            element={<RobotMapDetail />}
          />

          <Route
            path="/maps/:id"
            element={<RobotMapDetail />}
          />

          <Route path="/floors" element={<FloorList />} />

          <Route path="/floors/:id" element={<FloorDetail />} />

          <Route
            path="/aisles"
            element={<AisleList />}
          />

          <Route
            path="/aisles/:id"
            element={<AisleDetail />}
          />

          <Route
            path="/shelf"
            element={<ShelfList />}
          />

          <Route
            path="/shelves"
            element={<ShelfList />}
          />

          <Route
            path="/shelves/:id"
            element={<ShelfDetail />}
          />

          <Route
            path="/tasks"
            element={<TaskList />}
          />

          <Route
            path="/operations"
            element={<OperationsPage />}
          />
          <Route
            path="/robots"
            element={<RobotManagementPage />}
          />
          <Route
            path="/robots/3d"
            element={<Robot3DStudioPage />}
          />

          <Route
            path="/tasks/create"
            element={<TaskCreate />}
          />

          <Route
            path="/tasks/:id"
            element={<Navigate to="/tasks" replace />}
          />

          <Route
            path="/workflows"
            element={<WorkflowList />}
          />

          <Route
            path="/workflows/create"
            element={<WorkflowCreate />}
          />

          <Route
            path="/workflows/:id"
            element={<WorkflowDetail />}
          />

          <Route
            path="/schedules"
            element={<ScheduleList />}
          />

          <Route
            path="/camera-test"
            element={
              <LibrarianRestrictedRoute>
                <ShelfCameraTest />
              </LibrarianRestrictedRoute>
            }
          />

          <Route
            path="/rows"
            element={<Navigate to="/aisles" replace />}
          />

          <Route path="/iii-row" element={<Navigate to="/aisles" replace />} />

          <Route
            path="/book"
            element={<BookList />}
          />

          <Route
            path="/book-categories"
            element={<CategoryList />}
          />

          <Route
            path="/book-categories/:id"
            element={<CategoryDetail />}
          />

          <Route
            path="/book/:id"
            element={<BookDetail />}
          />

          <Route
            path="/book-items/:id"
            element={<BookItemDetail />}
          />

          {/* Book Transactions Routes */}
          <Route
            path="/book-transactions"
            element={<BookTransactionsHub />}
          />

          <Route
            path="/book-transactions/receipts/new"
            element={<ReceiptCreate />}
          />

          <Route
            path="/book-transactions/receipts/:id"
            element={<ReceiptDetail />}
          />

          <Route
            path="/book-transactions/issues/new"
            element={<IssueCreate />}
          />

          <Route
            path="/book-transactions/issues/:id"
            element={<IssueDetail />}
          />

          {/* Aliases & Redirects */}
          <Route
            path="/circulation"
            element={<Navigate to="/book-transactions" replace />}
          />

          <Route
            path="/circulation/receipts/new"
            element={<Navigate to="/book-transactions/receipts/new" replace />}
          />

          <Route
            path="/circulation/receipts/:id"
            element={<Navigate to="/book-transactions/receipts/:id" replace />}
          />

          <Route
            path="/circulation/issues/new"
            element={<Navigate to="/book-transactions/issues/new" replace />}
          />

          <Route
            path="/circulation/issues/:id"
            element={<Navigate to="/book-transactions/issues/:id" replace />}
          />

          <Route
            path="/transactions"
            element={<Navigate to="/book-transactions" replace />}
          />

          <Route
            path="/receipts"
            element={<Navigate to="/book-transactions" replace />}
          />

          <Route
            path="/issues"
            element={<Navigate to="/book-transactions?tab=issues" replace />}
          />

          <Route
            path="/inventory"
            element={<InventoryPage />}
          />

          <Route
            path="/inventory-results"
            element={<InventoryResultsPage />}
          />

          <Route
            path="/alerts"
            element={<PlaceholderPage title="Cảnh báo" />}
          />

          <Route
            path="/history"
            element={<PlaceholderPage title="Lịch sử" />}
          />

          <Route
            path="/reports/:reportType/:reportId"
            element={<ReportDetailPage />}
          />

          <Route
            path="/reports"
            element={<ReportsPage />}
          />

          <Route
            path="/vision-test"
            element={<VisionInspectPage />}
          />

          <Route
            path="/settings"
            element={<PlaceholderPage title="Cài đặt" />}
          />
        </Route>

        <Route
          path="*"
          element={<Navigate to="/login" replace />}
        />
      </Routes>
    </BrowserRouter>
  )
}

export default AppRouter
