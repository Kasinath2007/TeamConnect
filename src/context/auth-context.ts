import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { UserRole } from '../types/auth'
import type { Profile } from '../types/database'

export interface SignInResult {
  role: UserRole | null
  error: string | null
}

export interface MemberSignupPayload {
  memberId: string
  fullName: string
  email: string
  password: string
  department: string
  jobTitle: string
  skills: string[]
  bio: string
  teamId?: string
  githubUrl: string
  linkedinUrl: string
  whatsappOptIn?: boolean
}

export interface MemberSignupResult {
  memberId: string | null
  emailConfirmationRequired: boolean
  teamJoined?: boolean
  teamError?: string | null
  error: string | null
}

export interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: Profile | null
  avatarUrl: string | null
  role: UserRole | null
  loading: boolean
  roleError: string | null
  refreshProfile: () => Promise<void>
  signInAdmin: (email: string, password: string) => Promise<SignInResult>
  signInMember: (memberId: string, password: string) => Promise<SignInResult>
  signUpMember: (payload: MemberSignupPayload) => Promise<MemberSignupResult>
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
