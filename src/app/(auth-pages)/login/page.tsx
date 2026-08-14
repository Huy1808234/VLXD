import { Metadata } from 'next'
import { LoginForm } from '../../../components/auth/login-form'
import { Boxes, Headphones, KeyRound } from 'lucide-react'
import styles from './login.module.css'

export const metadata: Metadata = {
  title: 'Bãi Cát Đá Vật liệu Xây dựng Thống Nhất - Đăng nhập hệ thống ERP',
}

export default function LoginPage() {
  return (
    <div className={styles.pageContainer}>
      {/* Subtle Background Layer */}
      <div className={styles.backgroundLayer}>
        <div className={styles.backgroundOverlay} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt="Bãi Cát Đá Vật liệu Xây dựng"
          className={styles.backgroundImage}
          src="https://lh3.googleusercontent.com/aida/AP1WRLv7q-fv_sRDsiNjxMmiNi2ZNcCvi26jhGyy4iM-z-sqDtk5eqQyyOrzfH5yvCtPNpVVhyzvITrDrKVZ8T79wn3Xd7We-QGVXlTSiHvPnHaO6jFc8d5I5IffheeeQkoGLJzNkGiqwStgj4KEIfpD_PYogPKkMBGNhDu50Cb46sMM7gnNToJX_ltiDVqMKecyeyFsls8fZMYGcKkHIgv3zMgnaBgICRbjbMMYj3NiyVXAWFlgBV88LO5G8Q"
        />
      </div>

      {/* Main Content Container */}
      <main className={styles.mainContent}>
        {/* Login Card */}
        <div className={styles.loginCard}>
          {/* Branding Header */}
          <div className={styles.brandingHeader}>
            <div className={styles.brandTitleRow}>
              <Boxes className={styles.brandIcon} />
              <h1 className={styles.brandTitle}>
                Thống Nhất
              </h1>
            </div>
          </div>

          {/* Login Form */}
          <LoginForm />
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className={styles.pageFooter}>
        <p className={styles.copyrightText}>
          © 2017 Bãi Cát Đá Vật liệu Xây dựng Thống Nhất. All rights reserved. Industrial Materials Management Systems.
        </p>
      </footer>
    </div>
  )
}
