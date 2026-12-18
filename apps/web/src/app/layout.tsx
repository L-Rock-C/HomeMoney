import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#090d16' },
  ],
};

export const metadata: Metadata = {
  title: 'HomeMoney - Gestão Financeira Inteligente',
  description: 'Controle de finanças pessoais, balanço mensal e acerto de contas com terceiros.',
  icons: {
    icon: [
      { url: '/logo.svg', type: 'image/svg+xml' },
      { url: '/logo.png', type: 'image/png' },
    ],
    apple: '/logo.png',
  },
};

const themeInitScript = `
(function(){try{
var t=localStorage.getItem('homemoney-theme')||localStorage.getItem('theme');
if(t==='dark'){document.documentElement.classList.add('dark');}
else if(t==='aero'){
  document.documentElement.classList.add('theme-aero');
  var wp=localStorage.getItem('homemoney-aero-wallpaper')||'aero-blue';
  var map={'aero-waves':'/wallpapers/aero-waves.jpg','aero-flora':'/wallpapers/aero-flora.jpg','aero-sky':'/wallpapers/aero-sky.png','aero-teal':'/wallpapers/aero-teal.png','aero-blue':'/wallpapers/aero-blue.jpg'};
  document.documentElement.style.setProperty('--aero-bg-image',"url('"+(map[wp]||map['aero-blue'])+"')");
}}catch(e){}})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className={`${inter.className} min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased transition-colors duration-200`}>
        {children}
      </body>
    </html>
  );
}
