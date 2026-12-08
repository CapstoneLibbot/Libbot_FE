import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  Clock3,
  Loader2,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'

import { accountApi } from '@/features/accounts/api/accountApi'
import type { AccountRecord, AccountUpdateRequest } from '@/features/accounts/types/account'
import { getErrorMessage } from '@/services/http/error'

function displayRole(role: AccountRecord['role']) {
  if (typeof role === 'number') return role === 1 ? 'Quản trị viên' : role === 2 ? 'Thủ thư' : `Vai trò ${role}`
  if (role?.toLocaleLowerCase() === 'admin') return 'Quản trị viên'
  if (role?.toLocaleLowerCase() === 'librarian') return 'Thủ thư'
  return role || '—'
}

function displayStatus(status: AccountRecord['status']) {
  if (typeof status === 'number') return status === 1 ? 'Hoạt động' : status === 2 ? 'Ngừng hoạt động' : `Trạng thái ${status}`
  const normalized = status?.toLocaleLowerCase()
  if (normalized === 'active' || normalized === 'enabled') return 'Hoạt động'
  if (normalized === 'inactive' || normalized === 'disabled') return 'Ngừng hoạt động'
  return status || '—'
}

function roleValue(role: AccountRecord['role']) {
  if (typeof role === 'number') return role === 1 ? 1 : 2
  const normalized = role?.toLocaleLowerCase() ?? ''
  return normalized.includes('admin') ? 1 : 2
}

function statusValue(status: AccountRecord['status']) {
  if (typeof status === 'number') return status === 2 ? 2 : 1
  const normalized = status?.toLocaleLowerCase() ?? ''
  return normalized === 'inactive' || normalized === 'disabled' ? 2 : 1
}

function formatDate(value: string | null) {
  if (!value) return 'Chưa đăng nhập'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN')
}

export default function AccountDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [account, setAccount] = useState<AccountRecord | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const loadAccount = useCallback(async () => {
    if (!id) {
      setErrorMessage('Không tìm thấy mã tài khoản.')
      setIsLoading(false)
      return
    }
    setIsLoading(true)
    setErrorMessage('')
    try {
      setAccount(await accountApi.getAccountById(id))
    } catch (error) {
      setErrorMessage(getErrorMessage(error, 'Không thể tải thông tin tài khoản.'))
    } finally {
      setIsLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadAccount()
  }, [loadAccount])

  const handleUpdate = async (payload: AccountUpdateRequest) => {
    if (!id || !account) return
    setIsSaving(true)
    setEditError('')
    try {
      const updated = await accountApi.updateAccount(id, payload)
      setAccount({ ...account, ...payload, ...updated })
      setIsEditOpen(false)
    } catch (error) {
      setEditError(getErrorMessage(error, 'Không thể cập nhật tài khoản.'))
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center gap-2 text-sm text-[#687386]">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        Đang tải thông tin tài khoản...
      </div>
    )
  }

  if (!account) {
    return (
      <div className="min-h-full bg-[#f9f7fd] p-5 sm:p-8">
        <button type="button" onClick={() => navigate('/accounts')} className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Danh sách tài khoản
        </button>
        <div role="alert" className="border border-[#efc7c4] bg-[#fff1f0] p-4 text-sm text-[#a12820]">
          <p className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{errorMessage || 'Không tìm thấy tài khoản.'}</p>
          <button type="button" onClick={() => void loadAccount()} className="mt-2 font-semibold underline">Thử lại</button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-full bg-[#f5f7fb] p-5 text-[#17181c] sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <button type="button" onClick={() => navigate('/accounts')} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Danh sách tài khoản
        </button>

        <header className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#382878] via-[#5540a4] to-[#7666d6] p-6 text-white shadow-lg shadow-[#413388]/15 sm:p-8">
          <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[34px] border-white/5" />
          <div className="pointer-events-none absolute -bottom-28 right-40 h-56 w-56 rounded-full bg-white/5 blur-2xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/15 shadow-inner">
                <UserRound className="h-8 w-8" />
              </div>
              <div>
                <p className="text-sm font-medium text-white/70">Hồ sơ tài khoản</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{account.username || account.fullName}</h1>
                <p className="mt-1 text-sm text-white/75">{account.fullName}</p>
                <span className={[
                  'mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                  statusValue(account.status) === 1 ? 'bg-emerald-300/20 text-emerald-100' : 'bg-white/15 text-white/85',
                ].join(' ')}>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {displayStatus(account.status)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditError('')
                setIsEditOpen(true)
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/25 bg-white/15 px-4 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/25"
            >
              <Pencil className="h-4 w-4" />
              Cập nhật
            </button>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
          <section className="overflow-hidden rounded-2xl border border-[#e5e8f0] bg-white shadow-sm">
            <div className="border-b border-[#edf0f5] px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f0edff] text-primary">
                  <UserRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold">Thông tin cá nhân</h2>
                  <p className="text-xs text-[#81899a]">Thông tin liên hệ và định danh đăng nhập</p>
                </div>
              </div>
            </div>
            <dl className="divide-y divide-[#f0f1f5] px-5 sm:px-6">
              <DetailRow icon={<UserRound />} label="Tên đăng nhập" value={account.username} />
              <DetailRow icon={<BadgeCheck />} label="Họ và tên" value={account.fullName} />
              <DetailRow icon={<Mail />} label="Email" value={account.email} />
              <DetailRow icon={<Phone />} label="Số điện thoại" value={account.phone || 'Chưa cập nhật'} />
            </dl>
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#e5e8f0] bg-white shadow-sm">
            <div className="border-b border-[#edf0f5] px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eaf6ff] text-[#2773a8]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold">Quyền & hoạt động</h2>
                  <p className="text-xs text-[#81899a]">Vai trò và lịch sử tài khoản</p>
                </div>
              </div>
            </div>
            <dl className="divide-y divide-[#f0f1f5] px-5 sm:px-6">
              <DetailRow icon={<ShieldCheck />} label="Vai trò" value={displayRole(account.role)} />
              <DetailRow icon={<BadgeCheck />} label="Trạng thái" value={displayStatus(account.status)} />
              <DetailRow icon={<CalendarDays />} label="Ngày tạo" value={formatDate(account.createdAtUtc)} />
              <DetailRow icon={<Clock3 />} label="Cập nhật lần cuối" value={formatDate(account.updatedAtUtc)} />
              <DetailRow icon={<Clock3 />} label="Đăng nhập lần cuối" value={formatDate(account.lastLoginAtUtc)} />
            </dl>
          </section>
        </div>

      </div>
      {isEditOpen && (
        <AccountEditDialog
          account={account}
          saving={isSaving}
          errorMessage={editError}
          onClose={() => setIsEditOpen(false)}
          onSubmit={handleUpdate}
        />
      )}
    </div>
  )
}

function DetailRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="grid gap-1 py-4 sm:grid-cols-[minmax(140px,0.7fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
      <dt className="flex items-center gap-2 text-sm text-[#727b8d]">
        <span className="text-[#9aa2b1] [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
        {label}
      </dt>
      <dd className="break-all whitespace-pre-wrap text-sm font-semibold text-[#252a35]">{value || '—'}</dd>
    </div>
  )
}

function AccountEditDialog({
  account,
  saving,
  errorMessage,
  onClose,
  onSubmit,
}: {
  account: AccountRecord
  saving: boolean
  errorMessage: string
  onClose: () => void
  onSubmit: (payload: AccountUpdateRequest) => void
}) {
  const [username, setUsername] = useState(account.username)
  const [fullName, setFullName] = useState(account.fullName)
  const [email, setEmail] = useState(account.email)
  const [phone, setPhone] = useState(account.phone ?? '')
  const [role, setRole] = useState(roleValue(account.role))
  const [status, setStatus] = useState(statusValue(account.status))

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit({
      username: username.trim(),
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      role,
      status,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151922]/55 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-edit-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#e5e8f0] bg-white shadow-2xl"
      >
        <header className="flex items-start justify-between border-b border-[#edf0f5] px-5 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f0edff] text-primary">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <h2 id="account-edit-title" className="text-lg font-bold">Cập nhật tài khoản</h2>
              <p className="mt-0.5 text-sm text-[#7b8393]">Chỉnh sửa thông tin và quyền truy cập.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Đóng"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687386] transition hover:bg-[#f1f2f5] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <EditField label="Tên đăng nhập">
              <input required maxLength={100} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className={editInputClass} />
            </EditField>
            <EditField label="Họ và tên">
              <input required maxLength={200} autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} className={editInputClass} />
            </EditField>
            <EditField label="Email">
              <input required type="email" maxLength={255} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={editInputClass} />
            </EditField>
            <EditField label="Số điện thoại">
              <input type="tel" maxLength={30} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={editInputClass} />
            </EditField>
            <EditField label="Vai trò">
              <select
                value={role}
                onChange={(event) => setRole(Number(event.target.value))}
                className={editInputClass}
              >
                <option value={2}>Thủ thư</option>
                <option value={1}>Quản trị viên</option>
              </select>
            </EditField>
            <EditField label="Trạng thái">
              <select value={status} onChange={(event) => setStatus(Number(event.target.value))} className={editInputClass}>
                <option value={1}>Hoạt động</option>
                <option value={2}>Ngừng hoạt động</option>
              </select>
            </EditField>
          </div>

          {errorMessage && (
            <p role="alert" className="flex items-center gap-2 rounded-lg border border-[#efc7c4] bg-[#fff1f0] px-3 py-2.5 text-sm text-[#a12820]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMessage}
            </p>
          )}

          <footer className="flex justify-end gap-2 border-t border-[#edf0f5] pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-lg border border-[#d7d9e2] px-4 text-sm font-semibold text-[#4c5362] transition hover:bg-[#f5f5f7] disabled:opacity-50">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:opacity-60">
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}

const editInputClass = 'h-10 w-full rounded-lg border border-[#d7dce5] bg-white px-3 text-sm text-[#252a35] outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10'

function EditField({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-semibold text-[#454c5a]">{label}{children}</label>
}
