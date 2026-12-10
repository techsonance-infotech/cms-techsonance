'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DashboardSidebar } from '@/components/dashboard/sidebar';
import { DashboardHeader } from '@/components/dashboard/header';
import { User } from '@/lib/auth';
import { Loader2 } from 'lucide-react';
import { AppErrorBoundary } from '@/components/ui/app-error-boundary';
import { clearClientSession, getStoredSessionToken, getStoredUser } from '@/lib/client-session';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const mainRef = useRef<HTMLElement | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    setIsNavigating(false);
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    const handleNavStart = (e: Event) => {
      const targetHref = String((e as CustomEvent)?.detail?.href || '');
      const targetPath = targetHref.split('?')[0];
      if (targetPath && targetPath !== pathname) {
        setIsNavigating(true);
      }
    };
    window.addEventListener('dashboard:nav-start', handleNavStart);
    return () => window.removeEventListener('dashboard:nav-start', handleNavStart);
  }, [pathname]);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [isLicenseExpired, setIsLicenseExpired] = useState(false);
  const [licenseExpiryDate, setLicenseExpiryDate] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    async function checkAuth() {
      const token = getStoredSessionToken();
      
      if (!token) {
        setIsRedirecting(true);
        router.push('/login');
        return;
      }

      const cachedUser = getStoredUser() as User | null;
      if (cachedUser) {
        setUser(cachedUser);
        setLoading(false);
      }

      try {
        const [response, settingsRes] = await Promise.all([
          fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/api/company-settings', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          }),
        ]);

        if (!response.ok) {
          clearClientSession();
          setIsRedirecting(true);
          router.push('/login');
          return;
        }

        const data = await response.json();
        const loggedUser = (data?.user ?? data?.data ?? null) as User | null;
        setUser(loggedUser);

        if (loggedUser && settingsRes.ok) {
          const settingsRawText = await settingsRes.text();
          const settingsData = JSON.parse(settingsRawText);
          const settings = settingsData?.data;

          // Enforce onboarding check — redirect if not completed
          if (!settings || settings.onboardingCompleted !== true) {
            setIsRedirecting(true);
            router.push('/onboarding');
            return;
          }
          setCompanyName(settings.companyName || null);
          setLogoUrl(settings.logoUrl || settings.logo_url || null);
          if (typeof window !== 'undefined' && (settings.logoUrl || settings.logo_url)) {
            localStorage.setItem('tenant_logo_url', settings.logoUrl || settings.logo_url);
          }

          // Enforce trial key verification
          const licenseExpiresAt = settings.tenant?.licenseExpiresAt;
          if (licenseExpiresAt && new Date(licenseExpiresAt) < new Date()) {
             setIsLicenseExpired(true);
             setLicenseExpiryDate(licenseExpiresAt);
          }
        }
      } catch (error) {
        setIsRedirecting(true);
        router.push('/login');
      } finally {
        setLoading(false);
      }
    }

    checkAuth();

    if (typeof window !== 'undefined') {
      const handleUserUpdate = () => {
        void checkAuth();
      };
      const handleLogoUpdate = (e: any) => {
        if (e?.detail?.logoUrl) {
          setLogoUrl(e.detail.logoUrl);
        } else {
          void checkAuth();
        }
      };
      window.addEventListener('user-updated', handleUserUpdate);
      window.addEventListener('logo-updated', handleLogoUpdate);
      return () => {
        window.removeEventListener('user-updated', handleUserUpdate);
        window.removeEventListener('logo-updated', handleLogoUpdate);
      };
    }
  }, [router]);

  if (loading || isRedirecting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (isLicenseExpired) {
    return (
      <div className="flex h-screen bg-slate-50 dark:bg-[#07111E] overflow-hidden font-sans items-center justify-center p-6 relative">
        <div className="absolute top-0 right-0 w-80 h-80 bg-rose-500/5 rounded-full blur-3xl -mr-32 -mt-32" />
        
        <div className="w-full max-w-lg bg-white dark:bg-[#0A1A2F] p-8 rounded-3xl border border-rose-500/10 shadow-2xl text-center space-y-6 animate-in zoom-in duration-500">
          <div className="w-20 h-20 bg-rose-100 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/30 rounded-full flex items-center justify-center mx-auto shadow-inner">
            <span className="text-4xl">🔒</span>
          </div>
          
          <div className="space-y-2">
            <h1 className="text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              Evaluation Trial Expired
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm leading-relaxed max-w-md mx-auto">
              Your 14-day free trial period for the workspace has ended. To resume managing your business, please active your workspace license.
            </p>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-4 text-left text-xs font-semibold">
            <div className="space-y-1">
              <span className="text-slate-400">Workspace Status</span>
              <p className="text-rose-600 font-bold">Suspended</p>
            </div>
            <div className="space-y-1">
              <span className="text-slate-400">Trial Ended On</span>
              <p className="text-slate-800 dark:text-slate-200">
                {licenseExpiryDate ? new Date(licenseExpiryDate).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Expired'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => {
                clearClientSession();
                router.push('/login');
              }}
              className="flex-1 h-11 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-350 font-bold rounded-xl text-xs transition-all"
            >
              Sign Out
            </button>
            <a
              href="mailto:support@techsonance.com?subject=Activate Workspace License"
              className="flex-1 h-11 bg-gradient-to-r from-[#245C80] to-[#337BAA] hover:opacity-95 text-white font-bold rounded-xl text-xs flex items-center justify-center shadow-md transition-all"
            >
              Contact Corporate Billing
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <DashboardSidebar user={user} companyName={companyName || undefined} logoUrl={logoUrl || undefined} />
      
      {/* Mobile Sidebar Sheet Drawer */}
      <Sheet open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
        <SheetContent side="left" className="p-0 w-64 bg-sidebar border-r-0">
          <div className="sr-only">
            <SheetTitle>Navigation Menu</SheetTitle>
          </div>
          <DashboardSidebar 
            user={user} 
            isMobile 
            onClose={() => setMobileSidebarOpen(false)} 
            companyName={companyName || undefined}
            logoUrl={logoUrl || undefined}
          />
        </SheetContent>
      </Sheet>

      <div className="flex-1 flex flex-col min-w-0 h-full relative">
        {isNavigating && (
          <div className="absolute top-0 left-0 right-0 z-50 h-0.5 bg-[#f87941]/25 overflow-hidden pointer-events-none">
            <div className="h-full w-1/2 bg-[#f87941] animate-pulse rounded-r-full" />
          </div>
        )}
        <DashboardHeader user={user} onMenuClick={() => setMobileSidebarOpen(true)} />
        <main ref={mainRef} className="flex-1 p-6 overflow-y-auto">
          <AppErrorBoundary title="Dashboard module unavailable" description="We couldn't render this dashboard section.">
            {children}
          </AppErrorBoundary>
        </main>
      </div>
    </div>
  );
}
