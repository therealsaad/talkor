import { fileURLToPath } from 'node:url'

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Class 2 shares its reviewed-draft contract with the backend at repo root.
  turbopack: { root: fileURLToPath(new URL('..', import.meta.url)) },
  // Next.js handles local images via its optimizer in production on supported hosts.
  // Retain image dimensions to prevent layout shifts, and use WebP where supplied.
  images: { formats: ['image/avif', 'image/webp'] },
}
export default nextConfig
