import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  Clock3,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'

import { accountApi } from '@/features/accounts/api/accountApi'
import type {
  AccountProfileUpdateRequest,
  AccountRecord,
} from '@/features/accounts/types/account'
import { clearAuthTokens, getAuthSession } from '@/services/http/authTokens'
import { httpClient } from '@/services/http/client'
import { getErrorMessage } from '@/services/http/error'

function displayRole(role: AccountRecord['role']) {
  if (typeof role === 'number') return role === 1 ? 'Quản trị viên' : role === 2 ? 'Thủ thư' : `Vai trò ${role}`
  const normalized = role?.toLocaleLowerCase()
  if (normalized === 'admin') return 'Quản trị viên'
  if (normalized === 'librarian') return 'Thủ thư'
  return role || '—'
}

function formatDate(value: string | null) {
  if (!value) return 'Chưa đăng nhập'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN')
}

export default function AccountProfile() {
  const navigate = useNavigate()
  const [account, setAccount] = useState<AccountRecord | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  const loadProfile = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const accountId = getAuthSession()?.id
      if (!accountId) {
        setAccount(null)
        setErrorMessage('Không thể xác định mã tài khoản từ token đăng nhập.')
        return
      }

      setAccount(await accountApi.getAccountById(accountId))
    } catch (error) {
      setErrorMessage(getErrorMessage(error, 'Không thể tải hồ sơ tài khoản.'))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadProfile()
  }, [loadProfile])

  const handleUpdate = async (payload: AccountProfileUpdateRequest) => {
    setIsSaving(true)
    setEditError('')
    try {
      setAccount(await accountApi.updateMyAccount(payload))
      setIsEditOpen(false)
    } catch (error) {
      setEditError(getErrorMessage(error, 'Không thể cập nhật hồ sơ.'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleLogout = async () => {
    setIsLoggingOut(true)
    setLogoutError('')
    try {
      await httpClient.post('/auth/logout')
      clearAuthTokens()
      navigate('/login', { replace: true })
    } catch (error) {
      setLogoutError(getErrorMessage(error, 'Không thể đăng xuất. Vui lòng thử lại.'))
    } finally {
      setIsLoggingOut(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center gap-2 text-sm text-[#687386]">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        Đang tải hồ sơ tài khoản...
      </div>
    )
  }

  if (!account) {
    return (
      <div className="min-h-full bg-[#f5f7fb] p-5 sm:p-8">
        <div role="alert" className="mx-auto max-w-3xl rounded-xl border border-[#efc7c4] bg-[#fff1f0] p-4 text-sm text-[#a12820]">
          <p className="flex items-center gap-2"><AlertCircle className="h-4 w-4" />{errorMessage || 'Không tìm thấy hồ sơ tài khoản.'}</p>
          <button type="button" onClick={() => void loadProfile()} className="mt-2 font-semibold underline">Thử lại</button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-full bg-[#f5f7fb] p-5 text-[#17181c] sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Quay lại
        </button>

        <header className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#382878] via-[#5540a4] to-[#7666d6] p-6 text-white shadow-lg shadow-[#413388]/15 sm:p-8">
          <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[34px] border-white/5" />
          <div className="relative flex flex-wrap items-start justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/15">
                <UserRound className="h-8 w-8" />
              </div>
              <div>
                <p className="text-sm font-medium text-white/70">Hồ sơ của tôi</p>
                <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{account.username || 'Người dùng'}</h1>
                <p className="mt-1 text-sm text-white/75">{account.fullName || 'Chưa cập nhật họ tên'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditError('')
                setIsEditOpen(true)
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/25 bg-white/15 px-4 text-sm font-semibold text-white transition hover:bg-white/25"
            >
              <Pencil className="h-4 w-4" />
              Cập nhật hồ sơ
            </button>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
          <ProfileCard
            title="Thông tin cá nhân"
            description="Thông tin liên hệ và tài khoản đăng nhập"
            icon={<UserRound />}
            rows={[
              { icon: <UserRound />, label: 'Tên đăng nhập', value: account.username },
              { icon: <BadgeCheck />, label: 'Họ và tên', value: account.fullName },
              { icon: <Mail />, label: 'Email', value: account.email },
              { icon: <Phone />, label: 'Số điện thoại', value: account.phone || 'Chưa cập nhật' },
            ]}
          />
          <ProfileCard
            title="Quyền & hoạt động"
            description="Thông tin chỉ xem, không thể chỉnh sửa tại đây"
            icon={<ShieldCheck />}
            rows={[
              { icon: <ShieldCheck />, label: 'Vai trò', value: displayRole(account.role) },
              { icon: <CalendarDays />, label: 'Ngày tạo', value: formatDate(account.createdAtUtc) },
              { icon: <Clock3 />, label: 'Cập nhật lần cuối', value: formatDate(account.updatedAtUtc) },
              { icon: <Clock3 />, label: 'Đăng nhập lần cuối', value: formatDate(account.lastLoginAtUtc) },
            ]}
          />
        </div>

        <section className="space-y-3 border-t border-[#e1e5ed] pt-5">
          {logoutError && <p role="alert" className="text-sm text-[#a12820]">{logoutError}</p>}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#efc7c4] bg-white px-4 text-sm font-semibold text-[#b42318] transition hover:bg-[#fff1f0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoggingOut ? <RefreshCw className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
              {isLoggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
            </button>
          </div>
        </section>
      </div>

      {isEditOpen && (
        <AccountProfileEditDialog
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

function ProfileCard({
  title,
  description,
  icon,
  rows,
}: {
  title: string
  description: string
  icon: React.ReactNode
  rows: { icon: React.ReactNode; label: string; value: string }[]
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#e5e8f0] bg-white shadow-sm">
      <div className="border-b border-[#edf0f5] px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f0edff] text-primary [&>svg]:h-4 [&>svg]:w-4">{icon}</div>
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="text-xs text-[#81899a]">{description}</p>
          </div>
        </div>
      </div>
      <dl className="divide-y divide-[#f0f1f5] px-5 sm:px-6">
        {rows.map((row) => (
          <div key={row.label} className="grid gap-1 py-4 sm:grid-cols-[minmax(140px,0.7fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
            <dt className="flex items-center gap-2 text-sm text-[#727b8d]">
              <span className="text-[#9aa2b1] [&>svg]:h-3.5 [&>svg]:w-3.5">{row.icon}</span>
              {row.label}
            </dt>
            <dd className="break-all whitespace-pre-wrap text-sm font-semibold text-[#252a35]">{row.value || '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function AccountProfileEditDialog({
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
  onSubmit: (payload: AccountProfileUpdateRequest) => void
}) {
  const [username, setUsername] = useState(account.username)
  const [fullName, setFullName] = useState(account.fullName)
  const [email, setEmail] = useState(account.email)
  const [phone, setPhone] = useState(account.phone ?? '')

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit({
      username: username.trim(),
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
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
      <section role="dialog" aria-modal="true" aria-labelledby="account-profile-edit-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#e5e8f0] bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b border-[#edf0f5] px-5 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f0edff] text-primary"><Pencil className="h-4 w-4" /></div>
            <div>
              <h2 id="account-profile-edit-title" className="text-lg font-bold">Cập nhật hồ sơ</h2>
              <p className="mt-0.5 text-sm text-[#7b8393]">Vai trò và trạng thái không thể chỉnh sửa tại đây.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Đóng" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687386] transition hover:bg-[#f1f2f5] disabled:opacity-50">
            <X className="h-4 w-4" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <ProfileField label="Tên đăng nhập">
              <input required maxLength={100} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className={profileInputClass} />
            </ProfileField>
            <ProfileField label="Họ và tên">
              <input required maxLength={200} autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} className={profileInputClass} />
            </ProfileField>
            <ProfileField label="Email">
              <input required type="email" maxLength={255} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={profileInputClass} />
            </ProfileField>
            <ProfileField label="Số điện thoại">
              <input type="tel" maxLength={30} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={profileInputClass} />
            </ProfileField>
          </div>

          {errorMessage && (
            <p role="alert" className="flex items-center gap-2 rounded-lg border border-[#efc7c4] bg-[#fff1f0] px-3 py-2.5 text-sm text-[#a12820]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMessage}
            </p>
          )}

          <footer className="flex justify-end gap-2 border-t border-[#edf0f5] pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-lg border border-[#d7d9e2] px-4 text-sm font-semibold text-[#4c5362] transition hover:bg-[#f5f5f7] disabled:opacity-50">Hủy</button>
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

const profileInputClass = 'h-10 w-full rounded-lg border border-[#d7dce5] bg-white px-3 text-sm text-[#252a35] outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10'

function ProfileField({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-semibold text-[#454c5a]">{label}{children}</label>
}
