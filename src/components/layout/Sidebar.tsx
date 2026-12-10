import { Link, NavLink } from 'react-router'
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  Bot,
  ClipboardList,
  FileBarChart,
  Map,
  Layers3,
  Route,
  ScanSearch,
  Send,
  Settings,
  Tags,
  Warehouse,
  UsersRound,
} from 'lucide-react'
import {
  getAuthSession,
  isAdminRole,
  isLibrarianRole,
} from '@/services/http/authTokens'

const menuItems = [
  {
    label: 'LibBot',
    icon: Bot,
    path: '/libbot',
  },
  {
    label: 'Quản lý tài khoản',
    icon: UsersRound,
    path: '/accounts',
  },
  {
    label: 'Nhiệm vụ',
    icon: ClipboardList,
    path: '/tasks',
  },
  {
    label: 'Dispatch Workflow',
    icon: Send,
    path: '/dispatch',
  },
  {
    label: 'Vận hành v2',
    icon: Activity,
    path: '/v2/operations',
  },
  {
    label: 'Bản đồ & Vùng v2',
    icon: Map,
    path: '/v2/maps',
  },
  {
    label: 'Vẽ bản đồ (SLAM) v2',
    icon: ScanSearch,
    path: '/v2/mapping',
  },
  {
    label: 'Workflows',
    icon: Activity,
    path: '/workflows',
  },
  {
    label: 'Bản đồ',
    icon: Map,
    path: '/maps',
  },
  {
    label: 'Test Camera Kệ',
    icon: ScanSearch,
    path: '/camera-test',
  },
  {
    label: 'Lầu',
    icon: Layers3,
    path: '/floors',
  },
  {
    label: 'Dãy',
    icon: Route,
    path: '/aisles',
  },
  {
    label: 'Kệ',
    icon: Warehouse,
    path: '/shelves',
  },
  {
    label: 'Sách',
    icon: BookOpen,
    path: '/book',
  },
  {
    label: 'Thể loại sách',
    icon: Tags,
    path: '/book-categories',
  },
  {
    label: 'Mượn trả sách',
    icon: ArrowLeftRight,
    path: '/book-transactions',
  },
  {
    label: 'Báo cáo',
    icon: FileBarChart,
    path: '/reports',
  },
  {
    label: 'Cài đặt',
    icon: Settings,
    path: '/settings',
  },
]

function Sidebar() {
  const session = getAuthSession()
  const isAdmin = isAdminRole(session?.role ?? null)
  const visibleMenuItems = menuItems.filter(
    (item) => item.path !== '/accounts' || isAdmin,
  )
  const username = session?.username || session?.fullName || 'Người dùng'
  const roleLabel = isAdmin
    ? 'Quản trị viên'
    : isLibrarianRole(session?.role ?? null)
      ? 'Thủ thư'
      : 'Chưa xác định vai trò'

  return (
    <aside className="flex h-full w-[280px] shrink-0 flex-col border-r border-[#d9dce5] bg-[#f7f7fc]">
      {/* Brand */}
      <div className="flex h-[150px] shrink-0 items-center justify-center border-b border-[#d9dce5] px-5 py-1">
        <h1 className="flex w-full justify-center">
          <img
            src="/libbot-logo.png"
            alt="LibBot - Smart Library Management System"
            className="max-h-[140px] w-full max-w-[220px] object-contain"
          />
        </h1>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-1">
          {visibleMenuItems.map((item) => {
            const Icon = item.icon

            return (
              <NavLink
                key={item.label}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  [
                    'group flex h-[43px] w-full items-center gap-3 rounded-lg px-3.5',
                    'text-[14px] font-medium transition-all duration-150',
                    isActive
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-[#596174] hover:bg-[#ececf4] hover:text-[#17181c]',
                  ].join(' ')
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={[
                        'h-[17px] w-[17px] shrink-0',
                        isActive
                          ? 'text-white'
                          : 'text-[#737b8c] group-hover:text-[#3f4654]',
                      ].join(' ')}
                      strokeWidth={1.8}
                    />

                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            )
          })}
        </div>
      </nav>

      {/* User */}
      <div className="border-t border-[#d9dce5] p-4">
        <Link
          to="/profile"
          aria-label="Mở hồ sơ tài khoản đang đăng nhập"
          className="flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-[#ececf4]"
        >
          <UserBadge username={username} />
          <UserIdentity username={username} roleLabel={roleLabel} />
        </Link>
      </div>
    </aside>
  )
}

function UserBadge({ username }: { username: string }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">
      {username.charAt(0).toLocaleUpperCase()}
    </div>
  )
}

function UserIdentity({ username, roleLabel }: { username: string; roleLabel: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[14px] font-semibold text-[#252933]">{username}</p>
      <p className="mt-0.5 truncate text-[12px] text-[#747b8b]">{roleLabel}</p>
    </div>
  )
}

export default Sidebar
