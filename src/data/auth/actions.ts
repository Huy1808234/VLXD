'use server'

import { createClient } from '../../supabase-clients/server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

export type AuthState = {
  error?: string
  success?: boolean
  payload?: { email: string }
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email({ message: 'Email không hợp lệ.' }),
  password: z.string().min(1, { message: 'Vui lòng nhập mật khẩu.' })
})

export async function login(prevState: AuthState, formData: FormData): Promise<AuthState> {
  const rawEmail = formData.get('email') as string
  const rawPassword = formData.get('password') as string

  // Validate & Sanitize data
  const validatedFields = loginSchema.safeParse({
    email: rawEmail,
    password: rawPassword,
  })

  if (!validatedFields.success) {
    return { 
      error: validatedFields.error.issues[0].message,
      payload: { email: rawEmail || '' }
    }
  }

  const { email, password } = validatedFields.data

  const supabase = await createClient()

  // Gọi Supabase Auth
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    let errorMessage = 'Đã có lỗi xảy ra. Vui lòng thử lại sau.'
    
    // Xử lý lỗi chuẩn hơn với status code
    if (error.status === 400 || error.message.includes('Invalid login credentials')) {
      errorMessage = 'Email hoặc mật khẩu không chính xác.'
    } else if (error.message.includes('Email not confirmed')) {
      errorMessage = 'Email chưa được xác thực. Vui lòng kiểm tra hộp thư.'
    } else {
      // Bắn log ở Server để dev debug trên Production
      console.error('[AUTH ERROR - LOGIN]:', error)
    }

    return { 
      error: errorMessage,
      payload: { email } 
    }
  }

  // Cập nhật UI & Redirect
  revalidatePath('/', 'layout')
  redirect('/')
}

export async function logout() {
  const supabase = await createClient()
  
  const { error } = await supabase.auth.signOut()
  
  if (error) {
    // Log lại để theo dõi, không block user redirect
    console.error('[AUTH ERROR - LOGOUT]:', error)
  }

  revalidatePath('/', 'layout')
  redirect('/login')
}
