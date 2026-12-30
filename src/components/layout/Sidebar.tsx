import { Link, NavLink } from 'react-router'
import {
  Activity,
  BookOpen,
  Bot,
  CalendarClock,
  ClipboardList,
  FileBarChart,
  Layers3,
  Map,
  Route,
  Tags,
  UsersRound,
  Warehouse,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  getAuthSession,
  isAdminRole,
  isLibrarianRole,
} from '@/services/http/authTokens'

interface SidebarItem {
  label: string
  icon: LucideIcon
  path: string
}

interface SidebarGroup {
  title: string
  items: SidebarItem[]
}

const menuGroups: SidebarGroup[] = [
  {
    title: 'VẬN HÀNH',
    items: [
      {
        label: 'Trung tâm vận hành',
        icon: Activity,
        path: '/operations',
      },
      {
        label: 'Nhiệm vụ & Báo cáo',
        icon: FileBarChart,
        path: '/reports',
      },
    ],
  },
  {
    title: 'THIẾT LẬP HỆ THỐNG',
    items: [
      {
        label: 'Quản lý Robot',
        icon: Bot,
        path: '/robots',
      },
      {
        label: 'Quản lý Bản đồ',
        icon: Map,
        path: '/maps',
      },
      {
        label: 'Quy trình',
        icon: Activity,
        path: '/workflows',
      },
      {
        label: 'Lịch chạy quy trình',
        icon: CalendarClock,
        path: '/schedules',
      },
      {
        label: 'Nhiệm vụ',
        icon: ClipboardList,
        path: '/tasks',
      },
      {
        label: 'Kệ & Đầu sách',
        icon: Warehouse,
        path: '/shelves',
      },
      {
        label: 'Tầng thư viện',
        icon: Layers3,
        path: '/floors',
      },
      {
        label: 'Dãy kệ',
        icon: Route,
        path: '/aisles',
      },
      {
        label: 'Đầu sách',
        icon: BookOpen,
        path: '/book',
      },
      {
        label: 'Thể loại sách',
        icon: Tags,
        path: '/book-categories',
      },
      {
        label: 'Tài khoản',
        icon: UsersRound,
        path: '/accounts',
      },
    ],
  },
]

function Sidebar() {
  const session = getAuthSession()
  const isAdmin = isAdminRole(session?.role ?? null)
  const visibleGroups = menuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.path !== '/accounts' || isAdmin),
    }))
    .filter((group) => group.items.length > 0)
  const username = session?.username || session?.fullName || 'Người dùng'
  const roleLabel = isAdmin
    ? 'Quản trị viên'
    : isLibrarianRole(session?.role ?? null)
      ? 'Thủ thư'
      : 'Người vận hành'

  return (
    <aside className="app-sidebar flex h-full w-[280px] shrink-0 flex-col border-r border-[#d9dce5] bg-[#f7f7fc]">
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
        <div className="space-y-5">
          {visibleGroups.map((group) => (
            <div key={group.title}>
              <p className="mb-1.5 px-3.5 text-[11px] font-semibold tracking-wider text-[#8a92a4] uppercase">
                {group.title}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon

                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      className={({ isActive }) =>
                        [
                          'group flex h-[40px] w-full items-center gap-3 rounded-lg px-3.5',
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

                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}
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
