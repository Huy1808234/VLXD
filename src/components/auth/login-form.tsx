'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { login, AuthState } from '../../data/auth/actions'
import { Eye, EyeOff, Lock, User } from 'lucide-react'
import { Spinner } from '../ui/spinner'
// Force TS re-evaluation
import styles from './login-form.module.css'

function SubmitButton() {
  const { pending } = useFormStatus()

  return (
    <button
      type="submit"
      disabled={pending}
      className={styles.submitButton}
    >
      {pending ? (
        <>
          <Spinner className={styles.buttonSpinner} size={18} />
          Đang xử lý...
        </>
      ) : (
        'Đăng nhập'
      )}
    </button>
  )
}

const initialState: AuthState = {}

export function LoginForm() {
  const [state, formAction] = useActionState(login, initialState)
  const [showPassword, setShowPassword] = useState(false)

  return (
    <form action={formAction} className={styles.form}>
      {/* Email / Username Input */}
      <div className={styles.formGroup}>
        <label className={styles.label} htmlFor="email">
          Email / Tên đăng nhập
        </label>
        <div className={styles.inputWrapper}>
          <User className={styles.inputIcon} />
          <input
            className={styles.input}
            id="email"
            name="email"
            placeholder="Email@gmail.com"
            required
            type="text"
            defaultValue={(state as any)?.payload?.email || ''}
          />
        </div>
      </div>

      {/* Password Input */}
      <div className={styles.formGroup}>
        <label className={styles.label} htmlFor="password">
          Mật khẩu
        </label>
        <div className={styles.inputWrapper}>
          <Lock className={styles.inputIcon} />
          <input
            className={styles.input}
            id="password"
            name="password"
            placeholder="••••••••"
            required
            type={showPassword ? 'text' : 'password'}
          />
          <button
            className={styles.passwordToggle}
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiển thị mật khẩu'}
          >
            {showPassword ? (
              <EyeOff className={styles.toggleIcon} />
            ) : (
              <Eye className={styles.toggleIcon} />
            )}
          </button>
        </div>
      </div>

      {/* Form Options */}
      <div className={styles.optionsRow}>
        <label className={styles.checkboxLabel}>
          <input
            className={styles.checkbox}
            id="remember-me"
            name="remember-me"
            type="checkbox"
          />
          <span>Ghi nhớ đăng nhập</span>
        </label>
        <a className={styles.forgotPasswordLink} href="#">
          Quên mật khẩu?
        </a>
      </div>

      {/* Error Feedback */}
      {state?.error && (
        <div className={styles.errorMessage}>
          {state.error}
        </div>
      )}

      {/* Submit Button */}
      <div>
        <SubmitButton />
      </div>
    </form>
  )
}
