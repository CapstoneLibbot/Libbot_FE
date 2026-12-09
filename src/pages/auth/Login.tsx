import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react'

import { httpClient } from '@/services/http/client'
import {
  getAuthSession,
  isAdminRole,
  storeAuthenticatedUsername,
  storeTokenPair,
} from '@/services/http/authTokens'
import './login.css'

interface LoginResponse {
  accessToken?: string
  refreshToken?: string
}

function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState(
    () => localStorage.getItem('libbot_username') ?? '',
  )
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberUsername, setRememberUsername] = useState(
    () => localStorage.getItem('libbot_username') !== null,
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setIsSubmitting(true)

    try {
      const response = await httpClient.post<LoginResponse>('/auth/login', {
        emailOrUsername: username.trim(),
        password,
      })

      if (!response.accessToken || !response.refreshToken) {
        throw new Error('Phản hồi đăng nhập không có access token.')
      }

      storeTokenPair({ accessToken: response.accessToken, refreshToken: response.refreshToken })
      storeAuthenticatedUsername(username.trim())
      if (rememberUsername) {
        localStorage.setItem('libbot_username', username.trim())
      } else {
        localStorage.removeItem('libbot_username')
      }
      const from = (
        location.state as {
          from?: { pathname?: string; search?: string; hash?: string }
        } | null
      )?.from
      const session = getAuthSession()
      const requestedPath = from?.pathname ?? ''
      const requestedAccountId = requestedPath.match(/^\/accounts\/([^/]+)$/)?.[1]
      const canReturnToRequestedPath = Boolean(from) && (
        isAdminRole(session?.role ?? null)
        || (!requestedPath.startsWith('/accounts'))
        || (requestedAccountId !== undefined
          && decodeURIComponent(requestedAccountId) === session?.id)
      )
      const destination = canReturnToRequestedPath
        ? `${from?.pathname ?? '/'}${from?.search ?? ''}${from?.hash ?? ''}`
        : isAdminRole(session?.role ?? null) ? '/accounts' : '/maps'
      navigate(destination, { replace: true })
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Không thể đăng nhập. Vui lòng thử lại.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-shell" aria-label="Đăng nhập LibBot">
        <aside className="login-intro">
          <div className="login-brand">
            <img
              src="/libbot-logo.png"
              alt="LibBot - Smart Library Management System"
            />
          </div>

          <div className="login-intro-copy">
            <span className="login-eyebrow">
              <Sparkles size={14} />
              THƯ VIỆN THÔNG MINH
            </span>
            <h1>
              Kết nối tri thức,
              <br />
              <span>bắt đầu từ đây.</span>
            </h1>
            <p>
              Quản lý thư viện dễ dàng hơn với LibBot — người bạn đồng hành
              thông minh của mọi thủ thư.
            </p>
          </div>

          <div className="login-highlight">
            <div className="login-highlight-icon">
              <ShieldCheck size={20} />
            </div>
            <div>
              <strong>Không gian làm việc an toàn</strong>
              <span>Dành riêng cho đội ngũ thư viện của bạn</span>
            </div>
          </div>

          <div className="login-orbit login-orbit-one" />
          <div className="login-orbit login-orbit-two" />
          <div className="login-glow" />
        </aside>

        <div className="login-form-panel">
          <div className="login-form-content">
            <div className="login-mobile-brand">
              <img src="/libbot-logo.png" alt="LibBot" />
            </div>

            <div className="login-heading">
              <span className="login-heading-kicker">CỔNG THỦ THƯ</span>
              <h2>Chào mừng trở lại</h2>
              <p>Đăng nhập để tiếp tục công việc của bạn.</p>
            </div>

            <form className="login-form" onSubmit={handleSubmit}>
              <label className="login-field">
                <span>Tên đăng nhập hoặc email</span>
                <span className="login-input-wrap">
                  <UserRound size={18} aria-hidden="true" />
                  <input
                    autoComplete="username"
                    name="username"
                    placeholder="Nhập tên đăng nhập hoặc email"
                    required
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                </span>
              </label>

              <label className="login-field">
                <span>Mật khẩu</span>
                <span className="login-input-wrap">
                  <LockKeyhole size={18} aria-hidden="true" />
                  <input
                    autoComplete="current-password"
                    name="password"
                    placeholder="Nhập mật khẩu"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="login-password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    type="button"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>

              <div className="login-options">
                <label className="login-remember">
                  <input
                    checked={rememberUsername}
                    onChange={(event) => setRememberUsername(event.target.checked)}
                    type="checkbox"
                  />
                  <span>Ghi nhớ tên đăng nhập</span>
                </label>
                <span className="login-secure-note">
                  <LockKeyhole size={13} />
                  Bảo mật
                </span>
              </div>

              {errorMessage && (
                <p className="login-error" role="alert">
                  {errorMessage}
                </p>
              )}

              <button
                className="login-submit"
                disabled={isSubmitting}
                type="submit"
              >
                <span>{isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
                {!isSubmitting && <ArrowRight size={18} />}
              </button>
            </form>

            <p className="login-help">
              Cần hỗ trợ?{' '}
              <a href="mailto:support@libbot.vn">Liên hệ quản trị viên</a>
            </p>
          </div>

          <footer className="login-footer">
            <span>© 2026 LibBot</span>
            <span>Smart Library Management System</span>
          </footer>
        </div>
      </section>
    </main>
  )
}

export default Login
