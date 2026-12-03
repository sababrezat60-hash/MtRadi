import type { Metadata } from 'next';
import { Cairo, Archivo, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '600', '700'],
  variable: '--font-cairo',
  display: 'swap',
});

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-archivo',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'جهاز اللاسلكي التكتيكي — محاكاة تفاعلية',
  description:
    'محاكاة تفاعلية واقعية لجهاز لاسلكي شرطة محمول مع شاشة LCD ولوحة أرقام و5 موجات قابلة للتخصيص.',
  openGraph: {
    title: 'جهاز اللاسلكي التكتيكي — محاكاة تفاعلية',
    description:
      'محاكاة تفاعلية واقعية لجهاز لاسلكي شرطة محمول مع شاشة LCD ولوحة أرقام و5 موجات قابلة للتخصيص.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'جهاز اللاسلكي التكتيكي — محاكاة تفاعلية',
    description:
      'محاكاة تفاعلية واقعية لجهاز لاسلكي شرطة محمول مع شاشة LCD ولوحة أرقام و5 موجات قابلة للتخصيص.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${cairo.variable} ${archivo.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className="bg-[#0b0c0f] text-stone-100 antialiased selection:bg-emerald-500/30"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
