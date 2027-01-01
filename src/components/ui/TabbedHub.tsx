import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export interface HubTab {
  id: string;
  label: string;
  path?: string;
  render: () => React.ReactNode;
}

export function TabbedHub({ tabs, defaultTab }: { tabs: HubTab[]; defaultTab?: string }) {
  const location = useLocation();
  const navigate = useNavigate();

  const matchedByPath = tabs.find((t) => t.path && location.pathname === t.path);
  const [activeId, setActiveId] = useState<string>(matchedByPath?.id || defaultTab || tabs[0].id);

  useEffect(() => {
    const m = tabs.find((t) => t.path && location.pathname === t.path);
    setActiveId(m ? m.id : (defaultTab || tabs[0].id));
  }, [location.pathname, tabs, defaultTab]);

  const activeTab = tabs.find((t) => t.id === activeId) || tabs[0];

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-light-surface border border-light-outline-variant shadow-sm self-start"
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveId(tab.id);
                if (tab.path && location.pathname !== tab.path) {
                  navigate(tab.path);
                }
              }}
              className={`px-3.5 py-1.5 rounded-full text-label-md transition-colors ${
                active
                  ? 'bg-light-primary text-light-on-primary shadow-sm'
                  : 'text-[#6B6370] hover:text-[#3B0764] hover:bg-[#F9F6FB]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div>{activeTab.render()}</div>
    </div>
  );
}
