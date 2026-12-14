import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  AlertCircle,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  UsersRound,
  X,
} from 'lucide-react'

import { accountApi } from '@/features/accounts/api/accountApi'
import type { AccountCreateRequest, AccountRecord } from '@/features/accounts/types/account'
import { getErrorMessage } from '@/services/http/error'

const PAGE_SIZE = 20

function displayRole(role: AccountRecord['role']) {
  if (typeof role === 'number') return role === 1 ? 'Quản trị viên' : role === 2 ? 'Thủ thư' : `Vai trò ${role}`
  return role || '—'
}

function displayStatus(status: AccountRecord['status']) {
  if (typeof status === 'number') return status === 1 ? 'Hoạt động' : status === 2 ? 'Ngừng hoạt động' : `Trạng thái ${status}`
  const normalized = status?.toLocaleLowerCase()
  if (normalized === 'active') return 'Hoạt động'
  if (normalized === 'inactive') return 'Ngừng hoạt động'
  return status || '—'
}

export default function AccountList() {
  const navigate = useNavigate()
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const loadAccounts = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const result = await accountApi.getAccounts({
        page,
        pageSize: PAGE_SIZE,
        sortBy: 'createdAtUtc',
        sortOrder: 'desc',
      })
      setAccounts([...result.items].sort((first, second) =>
        (Date.parse(second.createdAtUtc) || 0) - (Date.parse(first.createdAtUtc) || 0)
        || second.id.localeCompare(first.id),
      ))
      setTotalCount(result.totalCount)
      setTotalPages(Math.max(1, result.totalPages))
    } catch (error) {
      setErrorMessage(getErrorMessage(error, 'Không thể tải danh sách tài khoản.'))
    } finally {
      setIsLoading(false)
    }
  }, [page])

  useEffect(() => {
    void loadAccounts()
  }, [loadAccounts])

  const openAccount = (accountId: string) => navigate(`/accounts/${accountId}`)

  const handleRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openAccount(id)
    }
  }

  const handleCreate = async (payload: AccountCreateRequest) => {
    setIsCreating(true)
    setCreateError('')
    try {
      await accountApi.createAccount(payload)
      setIsCreateOpen(false)
      setPage(1)
      if (page === 1) await loadAccounts()
    } catch (error) {
      setCreateError(getErrorMessage(error, 'Không thể tạo tài khoản.'))
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <div className="min-h-full bg-[#f9f7fd] p-5 text-[#17181c] sm:p-8">
      <div className="space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10">
              <UsersRound className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Quản lý tài khoản</h1>
              <p className="mt-0.5 text-sm text-[#596174]">Danh sách tài khoản người dùng hệ thống.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateError('')
              setIsCreateOpen(true)
            }}
            className="flex h-10 items-center gap-2 bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Thêm tài khoản
          </button>
        </header>

        {errorMessage && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border border-[#efc7c4] bg-[#fff1f0] px-4 py-3 text-sm text-[#a12820]">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMessage}
            </span>
            <button type="button" onClick={() => void loadAccounts()} className="font-semibold underline">
              Thử lại
            </button>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-[#687386]">
          <p>Hiển thị {accounts.length}/{totalCount} tài khoản</p>
          {isLoading && (
            <span role="status" className="flex items-center gap-1.5 text-primary">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Đang tải dữ liệu...
            </span>
          )}
        </div>

        <div className="overflow-hidden border border-[#d9dce5] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#d9dce5] bg-[#f5f4f8]">
                  <Header>Tên đăng nhập</Header>
                  <Header>Họ và tên</Header>
                  <Header>Vai trò</Header>
                  <Header>Trạng thái</Header>
                  <th className="w-24 px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wide text-[#3f4654]">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {accounts.length > 0 ? accounts.map((account) => (
                  <tr
                    key={account.id}
                    role="link"
                    tabIndex={0}
                    aria-label={`Xem chi tiết tài khoản ${account.username}`}
                    onClick={() => openAccount(account.id)}
                    onKeyDown={(event) => handleRowKeyDown(event, account.id)}
                    className="cursor-pointer border-b border-[#ececf1] last:border-b-0 hover:bg-[#faf9fc] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <td className="px-4 py-4 font-medium">{account.username || '—'}</td>
                    <td className="px-4 py-4">{account.fullName || '—'}</td>
                    <td className="px-4 py-4 text-[#596174]">{displayRole(account.role)}</td>
                    <td className="px-4 py-4">
                      <span className={[
                        'inline-flex rounded-full px-2.5 py-1 text-xs font-medium',
                        String(account.status).toLowerCase() === 'active' || account.status === 1
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600',
                      ].join(' ')}>
                        {displayStatus(account.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        title={`Xem chi tiết ${account.username}`}
                        aria-label={`Xem chi tiết ${account.username}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          openAccount(account.id)
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center text-[#596174] hover:bg-[#eff5ff] hover:text-primary"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                )) : !isLoading && !errorMessage ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-14 text-center">
                      <UsersRound className="mx-auto h-8 w-8 text-[#89909f]" />
                      <p className="mt-3 font-medium text-[#3f4654]">Chưa có tài khoản</p>
                      <p className="mt-1 text-sm text-[#7b8190]">Tài khoản sẽ xuất hiện tại đây sau khi được tạo.</p>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-3 text-sm">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || isLoading}
              className="h-9 border border-[#d7d9e2] bg-white px-3 font-medium disabled:opacity-50"
            >
              Trước
            </button>
            <span className="text-[#596174]">Trang {page}/{totalPages}</span>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page >= totalPages || isLoading}
              className="h-9 border border-[#d7d9e2] bg-white px-3 font-medium disabled:opacity-50"
            >
              Sau
            </button>
          </div>
        )}
      </div>

      {isCreateOpen && (
        <AccountCreateDialog
          saving={isCreating}
          errorMessage={createError}
          onClose={() => setIsCreateOpen(false)}
          onSubmit={handleCreate}
        />
      )}
    </div>
  )
}

function Header({ children }: { children: string }) {
  return (
    <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-[#3f4654]">
      {children}
    </th>
  )
}

function AccountCreateDialog({
  saving,
  errorMessage,
  onClose,
  onSubmit,
}: {
  saving: boolean
  errorMessage: string
  onClose: () => void
  onSubmit: (payload: AccountCreateRequest) => void
}) {
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState(2)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit({
      username: username.trim(),
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      phone: phone.trim(),
      role,
      status: 1,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151922]/45 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-create-title"
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto border border-[#d9dce5] bg-white shadow-xl"
      >
        <header className="flex items-start justify-between border-b border-[#e4e6eb] px-5 py-4">
          <div>
            <h2 id="account-create-title" className="text-lg font-semibold">Thêm tài khoản</h2>
            <p className="mt-1 text-sm text-[#687386]">Nhập thông tin để tạo tài khoản mới.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center text-[#687386] hover:bg-[#f1f2f5] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tên đăng nhập">
              <input required maxLength={100} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} />
            </Field>
            <Field label="Họ và tên">
              <input required maxLength={200} autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} className={inputClass} />
            </Field>
            <Field label="Email">
              <input required type="email" maxLength={255} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} />
            </Field>
            <Field label="Số điện thoại">
              <input type="tel" maxLength={30} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={inputClass} />
            </Field>
            <Field label="Mật khẩu">
              <input required type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} />
            </Field>
            <Field label="Vai trò">
              <select value={role} onChange={(event) => setRole(Number(event.target.value))} className={inputClass}>
                <option value={2}>Thủ thư</option>
                <option value={1}>Quản trị viên</option>
              </select>
            </Field>
          </div>

          {errorMessage && (
            <p role="alert" className="flex items-center gap-2 border border-[#efc7c4] bg-[#fff1f0] px-3 py-2 text-sm text-[#a12820]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMessage}
            </p>
          )}

          <footer className="flex justify-end gap-2 border-t border-[#e4e6eb] pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="h-10 border border-[#d7d9e2] px-4 text-sm font-medium hover:bg-[#f5f5f7] disabled:opacity-50">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60">
              {saving && <RefreshCw className="h-4 w-4 animate-spin" />}
              {saving ? 'Đang tạo...' : 'Tạo tài khoản'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}

const inputClass = 'h-10 w-full border border-[#d7d9e2] bg-white px-3 text-sm font-normal outline-none focus:border-primary'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-medium">{label}{children}</label>
}
