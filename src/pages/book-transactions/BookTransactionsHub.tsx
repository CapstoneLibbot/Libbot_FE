import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Filter,
  PackageMinus,
  PackagePlus,
  Plus,
  Search,
  XCircle,
} from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'

import { bookTransactionApi } from '@/features/book-transactions'
import type {
  BookIssueRecord,
  BookIssueStatus,
  BookIssueType,
  BookLoanRecord,
  BookReceiptRecord,
  BookReceiptStatus,
  BookReceiptType,
} from '@/features/book-transactions'

export default function BookTransactionsHub() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryTab = searchParams.get('tab')
  const activeTab = queryTab === 'receipts' || queryTab === 'issues' ? queryTab : 'loans'

  const [receipts, setReceipts] = useState<BookReceiptRecord[]>([])
  const [issues, setIssues] = useState<BookIssueRecord[]>([])
  const [loans, setLoans] = useState<BookLoanRecord[]>([])
  const [loanPage, setLoanPage] = useState(1)
  const [loanTotalPages, setLoanTotalPages] = useState(1)
  const [loanTotalCount, setLoanTotalCount] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [loanError, setLoanError] = useState<string | null>(null)
  const [legacyError, setLegacyError] = useState<string | null>(null)

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [receiptTypeFilter, setReceiptTypeFilter] = useState<'ALL' | BookReceiptType>('ALL')
  const [receiptStatusFilter, setReceiptStatusFilter] = useState<'ALL' | BookReceiptStatus>('ALL')
  const [issueTypeFilter, setIssueTypeFilter] = useState<'ALL' | BookIssueType>('ALL')
  const [issueStatusFilter, setIssueStatusFilter] = useState<'ALL' | BookIssueStatus>('ALL')

  useEffect(() => {
    let isMounted = true
    setIsLoading(true)

    void bookTransactionApi.getBookLoans(loanPage, 20)
      .then((loanData) => {
        if (!isMounted) return
        setLoans(loanData.items)
        setLoanTotalPages(Math.max(1, loanData.totalPages))
        setLoanTotalCount(loanData.totalCount)
        setLoanError(null)
      })
      .catch((cause: unknown) => {
        if (!isMounted) return
        setLoanError(cause instanceof Error ? cause.message : 'Không tải được danh sách mượn trả sách.')
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [loanPage])

  useEffect(() => {
    let isMounted = true
    Promise.all([bookTransactionApi.getReceipts(), bookTransactionApi.getIssues()])
      .then(([rData, iData]) => {
        if (!isMounted) return
        setReceipts(rData)
        setIssues(iData)
        setLegacyError(null)
      })
      .catch((cause: unknown) => {
        if (!isMounted) return
        setLegacyError(cause instanceof Error ? cause.message : 'Không tải được các phiếu mượn trả.')
      })

    return () => {
      isMounted = false
    }
  }, [])

  // KPI Calculations
  const returnedLoansCount = loans.filter((loan) => loan.status.toLowerCase() === 'returned').length
  const activeLoansCount = loans.filter((loan) =>
    ['borrowed', 'active', 'partiallyreturned', 'overdue'].includes(loan.status.toLowerCase()),
  ).length
  const booksOnCurrentPage = loans.reduce((total, loan) => total + loan.total, 0)

  const filteredLoans = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return loans
    return loans.filter((loan) =>
      loan.id.toLowerCase().includes(query) ||
      loan.status.toLowerCase().includes(query) ||
      loan.issueType.toLowerCase().includes(query) ||
      (loan.note ?? '').toLowerCase().includes(query) ||
      loan.items.some((item) =>
        item.barcode.toLowerCase().includes(query) ||
        item.bookId.toLowerCase().includes(query),
      ),
    )
  }, [loans, searchQuery])

  const renderLoanStatus = (status: string) => {
    const normalized = status.toLowerCase()
    const label = normalized === 'returned' || normalized === 'completed'
      ? 'Đã trả'
      : normalized === 'partiallyreturned'
        ? 'Trả một phần'
        : normalized === 'overdue'
          ? 'Quá hạn'
          : normalized === 'borrowed' || normalized === 'active'
            ? 'Đang mượn'
            : normalized === 'pending'
              ? 'Đang chờ'
              : normalized === 'cancelled'
                ? 'Đã hủy'
                : status
    const colorClass = label === 'Đã trả'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : label === 'Đang mượn'
        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
        : label === 'Trả một phần'
          ? 'bg-sky-50 text-sky-700 border-sky-200'
          : label === 'Đã hủy' || label === 'Quá hạn'
            ? 'bg-rose-50 text-rose-700 border-rose-200'
            : 'bg-amber-50 text-amber-700 border-amber-200'

    return (
      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${colorClass}`}>
        {label}
      </span>
    )
  }

  // Filtered Receipts
  const filteredReceipts = useMemo(() => {
    return receipts.filter((r) => {
      if (receiptTypeFilter !== 'ALL' && r.receiptType !== receiptTypeFilter) return false
      if (receiptStatusFilter !== 'ALL' && r.status !== receiptStatusFilter) return false
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase()
        const matchCode = (r.code || r.id).toLowerCase().includes(query)
        const matchNote = r.note?.toLowerCase().includes(query)
        const matchDetail = r.details.some(
          (d) =>
            d.barcode.toLowerCase().includes(query) ||
            d.title.toLowerCase().includes(query) ||
            d.isbn.toLowerCase().includes(query)
        )
        if (!matchCode && !matchNote && !matchDetail) return false
      }
      return true
    })
  }, [receipts, receiptTypeFilter, receiptStatusFilter, searchQuery])

  // Filtered Issues
  const filteredIssues = useMemo(() => {
    return issues.filter((i) => {
      if (issueTypeFilter !== 'ALL' && i.issueType !== issueTypeFilter) return false
      if (issueStatusFilter !== 'ALL' && i.status !== issueStatusFilter) return false
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase()
        const matchCode = (i.code || i.id).toLowerCase().includes(query)
        const matchNote = i.note?.toLowerCase().includes(query)
        const matchDetail = i.details.some(
          (d) =>
            d.barcode.toLowerCase().includes(query) ||
            d.title.toLowerCase().includes(query) ||
            d.isbn.toLowerCase().includes(query)
        )
        if (!matchCode && !matchNote && !matchDetail) return false
      }
      return true
    })
  }, [issues, issueTypeFilter, issueStatusFilter, searchQuery])

  const renderStatusBadge = (status: BookReceiptStatus | BookIssueStatus) => {
    switch (status) {
      case 'DRAFT':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            <Clock className="h-3 w-3" /> Bản nháp
          </span>
        )
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
            <AlertCircle className="h-3 w-3" /> Đang chờ
          </span>
        )
      case 'APPROVED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 border border-sky-200">
            <CheckCircle2 className="h-3 w-3" /> Đã duyệt
          </span>
        )
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="h-3 w-3" /> Hoàn tất
          </span>
        )
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 border border-rose-200">
            <XCircle className="h-3 w-3" /> Đã hủy
          </span>
        )
      default:
        return <span>{status}</span>
    }
  }

  const renderReceiptTypeBadge = (type: BookReceiptType) => {
    if (type === 'NEW_ACQUISITION') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 border border-blue-200">
          <PackagePlus className="h-3.5 w-3.5 text-blue-600" /> Nhập mới
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200">
        <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" /> Trả sách mượn
      </span>
    )
  }

  const renderIssueTypeBadge = (type: BookIssueType) => {
    if (type === 'BORROW_LOAN') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
          <ArrowUpRight className="h-3.5 w-3.5 text-indigo-600" /> Cho mượn
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 border border-amber-300">
        <PackageMinus className="h-3.5 w-3.5 text-amber-700" /> Thanh lý
      </span>
    )
  }

  return (
    <div className="min-h-full space-y-6 bg-slate-50/60 p-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ArrowLeftRight className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Mượn trả sách
              </h1>
              <p className="text-sm text-slate-500">
                Theo dõi danh sách mượn trả sách và quản lý các phiếu liên quan.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/book-transactions/receipts/new')}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary/90 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Tạo phiếu nhập sách
          </button>
          <button
            onClick={() => navigate('/book-transactions/issues/new')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition-colors"
          >
            <Plus className="h-4 w-4 text-slate-500" />
            Tạo phiếu mượn sách
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Tổng lượt mượn trả</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">{loanTotalCount}</p>
            <span className="text-xs text-slate-500">giao dịch</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Sách trên trang hiện tại</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">{booksOnCurrentPage}</p>
            <span className="text-xs text-slate-500">bản sách</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Đã trả (trang hiện tại)</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <AlertCircle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">{returnedLoansCount}</p>
            <span className="text-xs text-slate-500">giao dịch đã trả</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-slate-500">Đang mượn (trang hiện tại)</p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900">{activeLoansCount}</p>
            <span className="text-xs text-slate-500">giao dịch đang mượn</span>
          </div>
        </div>
      </div>

      {/* Tabs & Content */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {/* Tab Header */}
        <div className="flex border-b border-slate-200 px-6 pt-3">
          <button
            onClick={() => setSearchParams({ tab: 'loans' })}
            className={`flex items-center gap-2 border-b-2 pb-3.5 text-sm font-semibold transition-colors ${
              activeTab === 'loans'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ArrowLeftRight className="h-4 w-4" />
            Danh sách mượn trả
            <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              {loanTotalCount}
            </span>
          </button>
          <button
            onClick={() => setSearchParams({ tab: 'receipts' })}
            className={`flex items-center gap-2 border-b-2 pb-3.5 text-sm font-semibold transition-colors ${
              activeTab === 'receipts'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <PackagePlus className="h-4 w-4" />
            Phiếu trả sách
            <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              {receipts.length}
            </span>
          </button>

          <button
            onClick={() => setSearchParams({ tab: 'issues' })}
            className={`ml-8 flex items-center gap-2 border-b-2 pb-3.5 text-sm font-semibold transition-colors ${
              activeTab === 'issues'
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <PackageMinus className="h-4 w-4" />
            Phiếu mượn sách
            <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              {issues.length}
            </span>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm theo mã, tên sách, mã vạch, ghi chú..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-4 text-sm text-slate-800 placeholder-slate-400 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {legacyError && activeTab !== 'loans' && (
            <div role="alert" className="border-b border-rose-100 bg-rose-50 px-6 py-3 text-sm text-rose-700">
              Không thể tải phiếu: {legacyError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Filter className="h-3.5 w-3.5" /> Lọc theo:
            </div>

            {activeTab === 'loans' ? (
              <span className="text-xs text-slate-500">
                Tổng {loanTotalCount} lượt · Trang {loanPage} / {loanTotalPages}
              </span>
            ) : activeTab === 'receipts' ? (
              <>
                <select
                  value={receiptTypeFilter}
                  onChange={(e) => setReceiptTypeFilter(e.target.value as any)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="ALL">Tất cả loại phiếu trả</option>
                  <option value="NEW_ACQUISITION">Nhập mới</option>
                  <option value="BORROW_RETURN">Trả sách mượn</option>
                </select>

                <select
                  value={receiptStatusFilter}
                  onChange={(e) => setReceiptStatusFilter(e.target.value as any)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="DRAFT">Bản nháp</option>
                  <option value="PENDING">Đang chờ</option>
                  <option value="APPROVED">Đã duyệt</option>
                  <option value="COMPLETED">Hoàn tất</option>
                  <option value="CANCELLED">Đã hủy</option>
                </select>
              </>
            ) : (
              <>
                <select
                  value={issueTypeFilter}
                  onChange={(e) => setIssueTypeFilter(e.target.value as any)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="ALL">Tất cả loại phiếu mượn</option>
                  <option value="BORROW_LOAN">Cho mượn</option>
                  <option value="DISPOSAL">Thanh lý</option>
                </select>

                <select
                  value={issueStatusFilter}
                  onChange={(e) => setIssueStatusFilter(e.target.value as any)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="DRAFT">Bản nháp</option>
                  <option value="PENDING">Đang chờ</option>
                  <option value="APPROVED">Đã duyệt</option>
                  <option value="COMPLETED">Hoàn tất</option>
                  <option value="CANCELLED">Đã hủy</option>
                </select>
              </>
            )}
          </div>
        </div>

        {activeTab === 'loans' && (
          <div className="overflow-x-auto">
            {isLoading ? (
              <div className="flex h-48 items-center justify-center text-sm text-slate-500">
                Đang tải danh sách mượn trả sách...
              </div>
            ) : loanError ? (
              <div role="alert" className="flex h-48 flex-col items-center justify-center gap-2 px-4 text-center">
                <AlertCircle className="h-8 w-8 text-rose-500" />
                <p className="text-sm font-semibold text-slate-700">Không tải được danh sách mượn trả</p>
                <p className="text-xs text-rose-700">{loanError}</p>
              </div>
            ) : filteredLoans.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <ArrowLeftRight className="h-10 w-10 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">Không tìm thấy giao dịch mượn trả</p>
                <p className="text-xs text-slate-500">Thử thay đổi từ khóa tìm kiếm.</p>
              </div>
            ) : (
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3.5">Mã giao dịch</th>
                    <th className="px-6 py-3.5">Loại</th>
                    <th className="px-6 py-3.5">Ngày mượn</th>
                    <th className="px-6 py-3.5">Số sách</th>
                    <th className="px-6 py-3.5">Trạng thái</th>
                    <th className="px-6 py-3.5">Mã phiếu trả</th>
                    <th className="px-6 py-3.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLoans.map((loan) => (
                    <tr key={loan.id} className="hover:bg-slate-50/80">
                      <td className="px-6 py-4 font-mono font-medium text-slate-900">
                        {loan.id}
                      </td>
                      <td className="px-6 py-4">
                        {loan.issueType.toLowerCase() === 'borrow' ? 'Mượn sách' : loan.issueType}
                      </td>
                      <td className="px-6 py-4 text-slate-600">{loan.issueDate}</td>
                      <td className="px-6 py-4 font-semibold text-slate-900">{loan.total}</td>
                      <td className="px-6 py-4">{renderLoanStatus(loan.status)}</td>
                      <td className="px-6 py-4 font-mono text-xs">{loan.returnReceiptId || '—'}</td>
                      <td className="max-w-xs truncate px-6 py-4 text-xs text-slate-500" title={loan.note || ''}>
                        {loan.note || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {!isLoading && !loanError && loanTotalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-6 py-3">
                <span className="text-xs text-slate-500">
                  Trang {loanPage} / {loanTotalPages} · {loanTotalCount} lượt mượn trả
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={loanPage <= 1}
                    onClick={() => setLoanPage((page) => Math.max(1, page - 1))}
                    className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Trang trước
                  </button>
                  <button
                    type="button"
                    disabled={loanPage >= loanTotalPages}
                    onClick={() => setLoanPage((page) => Math.min(loanTotalPages, page + 1))}
                    className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Trang sau
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 1: Returned books */}
        {activeTab === 'receipts' && (
          <div className="overflow-x-auto">
            {isLoading ? (
              <div className="flex h-48 items-center justify-center text-sm text-slate-500">
                Đang tải phiếu trả...
              </div>
            ) : filteredReceipts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <PackagePlus className="h-10 w-10 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">Không tìm thấy phiếu trả</p>
                <p className="text-xs text-slate-500">Thử thay đổi bộ lọc hoặc tạo phiếu trả sách mới.</p>
              </div>
            ) : (
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3.5">Mã phiếu trả</th>
                    <th className="px-6 py-3.5">Loại</th>
                    <th className="px-6 py-3.5">Ngày trả</th>
                    <th className="px-6 py-3.5">Số bản</th>
                    <th className="px-6 py-3.5">Trạng thái</th>
                    <th className="px-6 py-3.5">Ghi chú</th>
                    <th className="px-6 py-3.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReceipts.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => navigate(`/book-transactions/receipts/${r.id}`)}
                      className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-6 py-4 font-mono font-medium text-slate-900">
                        {r.code || r.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="px-6 py-4">{renderReceiptTypeBadge(r.receiptType)}</td>
                      <td className="px-6 py-4 text-slate-600">{r.receivedDate}</td>
                      <td className="px-6 py-4 font-semibold text-slate-900">{r.total}</td>
                      <td className="px-6 py-4">{renderStatusBadge(r.status)}</td>
                      <td className="max-w-xs truncate px-6 py-4 text-xs text-slate-500" title={r.note || ''}>
                        {r.note || '-'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            navigate(`/book-transactions/receipts/${r.id}`)
                          }}
                          className="font-medium text-primary hover:underline"
                        >
                          Xem chi tiết
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 2: Borrowed books */}
        {activeTab === 'issues' && (
          <div className="overflow-x-auto">
            {isLoading ? (
              <div className="flex h-48 items-center justify-center text-sm text-slate-500">
                Đang tải phiếu mượn...
              </div>
            ) : filteredIssues.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <PackageMinus className="h-10 w-10 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">Không tìm thấy phiếu mượn</p>
                <p className="text-xs text-slate-500">Thử thay đổi bộ lọc hoặc tạo phiếu mượn sách mới.</p>
              </div>
            ) : (
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3.5">Mã phiếu mượn</th>
                    <th className="px-6 py-3.5">Loại</th>
                    <th className="px-6 py-3.5">Ngày mượn</th>
                    <th className="px-6 py-3.5">Số bản</th>
                    <th className="px-6 py-3.5">Trạng thái</th>
                    <th className="px-6 py-3.5">Ghi chú</th>
                    <th className="px-6 py-3.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIssues.map((i) => (
                    <tr
                      key={i.id}
                      onClick={() => navigate(`/book-transactions/issues/${i.id}`)}
                      className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-6 py-4 font-mono font-medium text-slate-900">
                        {i.code || i.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="px-6 py-4">{renderIssueTypeBadge(i.issueType)}</td>
                      <td className="px-6 py-4 text-slate-600">{i.issueDate}</td>
                      <td className="px-6 py-4 font-semibold text-slate-900">{i.total}</td>
                      <td className="px-6 py-4">{renderStatusBadge(i.status)}</td>
                      <td className="max-w-xs truncate px-6 py-4 text-xs text-slate-500" title={i.note || ''}>
                        {i.note || '-'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            navigate(`/book-transactions/issues/${i.id}`)
                          }}
                          className="font-medium text-primary hover:underline"
                        >
                          Xem chi tiết
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
