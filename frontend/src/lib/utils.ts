import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))
export const APP_NAME = import.meta.env.VITE_APP_NAME || 'TaskFlow'
