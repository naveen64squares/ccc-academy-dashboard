import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { GeminiAgentWidget } from '../GeminiAgentWidget';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#f4f6f9]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-h-screen flex-col lg:pl-64">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />
        <main className="mobile-main-pad flex-1 px-3.5 py-4 pb-20 sm:px-6 sm:py-6 md:pb-8 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
      <MobileBottomNav />
      <GeminiAgentWidget />
    </div>
  );
}
