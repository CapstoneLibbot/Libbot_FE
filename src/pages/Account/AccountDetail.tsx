import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { AlertCircle, ArrowLeft, Loader2, UserRound } from 'lucide-react'

import { accountApi } from '@/features/accounts/api/accountApi'
import type { AccountRecord } from '@/features/accounts/types/account'
import { getErrorMessage } from '@/services/http/error'

function displayRole(role: AccountRecord['role']) {
  if (typeof role === 'number') return role === 1 ? 'Quản trị viên' : role === 2 ? 'Thủ thư' : `Vai trò ${role}`
  return role || '—'
}

function displayStatus(status: AccountRecord['status']) {
  if (typeof status === 'number') return status === 1 ? 'Hoạt động' : status === 2 ? 'Không hoạt động' : `Trạng thái ${status}`
  const normalized = status?.toLocaleLowerCase()
  if (normalized === 'active') return 'Hoạt động'
  if (normalized === 'inactive') return 'Không hoạt động'
  return status || '—'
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
    <div className="min-h-full bg-[#f9f7fd] p-5 text-[#17181c] sm:p-8">
      <div className="space-y-5">
        <button type="button" onClick={() => navigate('/accounts')} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Danh sách tài khoản
        </button>

        <header className="flex items-start gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10">
            <UserRound className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{account.fullName || account.username}</h1>
            <p className="mt-0.5 text-sm text-[#596174]">Chi tiết tài khoản</p>
          </div>
        </header>

        <section className="overflow-hidden border border-[#d9dce5] bg-white">
          <h2 className="border-b border-[#e4e6eb] px-5 py-4 text-base font-semibold">Thông tin tài khoản</h2>
          <dl className="divide-y divide-[#ececf1]">
            <DetailRow label="Mã tài khoản" value={account.id} />
            <DetailRow label="Tên đăng nhập" value={account.username} />
            <DetailRow label="Họ và tên" value={account.fullName} />
            <DetailRow label="Email" value={account.email} />
            <DetailRow label="Số điện thoại" value={account.phone || 'Chưa cập nhật'} />
            <DetailRow label="Vai trò" value={displayRole(account.role)} />
            <DetailRow label="Trạng thái" value={displayStatus(account.status)} />
            <DetailRow label="Ngày tạo" value={formatDate(account.createdAtUtc)} />
            <DetailRow label="Cập nhật lần cuối" value={formatDate(account.updatedAtUtc)} />
            <DetailRow label="Đăng nhập lần cuối" value={formatDate(account.lastLoginAtUtc)} />
          </dl>
        </section>
      </div>
    </div>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 px-5 py-3.5 sm:grid-cols-[200px_1fr] sm:gap-4">
      <dt className="text-sm text-[#687386]">{label}</dt>
      <dd className="break-all whitespace-pre-wrap text-sm font-medium text-[#17181c]">{value || '—'}</dd>
    </div>
  )
}
