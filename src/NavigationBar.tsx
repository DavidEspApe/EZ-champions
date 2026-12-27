import { Zap, Settings, Sun, CloudRain, CloudFog, Snowflake, Leaf, Eye, Cloud, Heart } from 'lucide-react';
import type { AppMode, Weather, Terrain } from './App';
import { MessageSquare } from 'lucide-react';

interface NavProps {
  activeMode: AppMode; setActiveMode: (mode: AppMode) => void;
  weather: Weather; setWeather: (w: Weather) => void;
  terrain: Terrain; setTerrain: (t: Terrain) => void;
  onSupport: () => void;
  onFeedback: () => void;
}

export default function NavigationBar({ activeMode, setActiveMode, weather, setWeather, terrain, setTerrain, onSupport, onFeedback }: NavProps) {
  const modes = [
    { id: 'speed', label: 'Speed', icon: <Zap size={18} /> },
    { id: 'advanced', label: 'Advanced', icon: <Settings size={18} /> },
  ];

  return (
    <nav className="w-full bg-slate-900 border-b border-slate-800 text-white px-3 py-2 lg:p-4 z-50 shadow-lg min-h-[64px] lg:min-h-[80px] flex items-center relative">
      {/* LOGO GIGANTE ESQUINA SUPERIOR IZQUIERDA */}
      <div className="absolute top-1 md:top-1/2 md:-translate-y-1/2 left-2 lg:left-6 flex items-center shrink-0 cursor-default select-none z-[100] hover:scale-105 transition-transform">
        <img src="/ez-logo.png" alt="EZ Champions Logo" className="h-12 w-12 min-[360px]:h-14 min-[360px]:w-14 lg:h-[70px] lg:w-[70px] object-contain drop-shadow-[0_0_12px_rgba(250,204,21,0.8)]" />
      </div>

      {/* Grid de 3 columnas fijas en desktop, flex-col en m?vil */}
      <div className="max-w-7xl lg:max-w-none mx-auto flex flex-col gap-2 md:flex-row md:justify-center lg:grid lg:grid-cols-[1fr_auto_1fr] items-center w-full">
        
        {/* COLUMNA 1: LOGO (Centrado en m?vil, Izquierda en desktop) */}
        <div className="hidden lg:block w-full"></div>

        {/* COLUMNA 2: MODOS (Centrado, con scroll en m?vil) */}
        <div className="flex justify-center p-1 lg:p-2">
          <div className="flex bg-slate-800 p-1 rounded-full border border-slate-700 min-w-max">
            {modes.map((mode) => (
              <button 
                key={mode.id} 
                onClick={() => setActiveMode(mode.id as AppMode)} 
                className={`flex items-center gap-2 px-3 py-2 lg:px-4 rounded-full text-sm font-medium transition-all duration-300 ${activeMode === mode.id ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}
              >
                {mode.icon} <span>{mode.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* COLUMNA 3: TOGGLES Y DONACIONES (Centrado en m?vil, Derecha en desktop, con scroll en m?vil) */}
        <div className={`justify-center lg:justify-end lg:w-full lg:p-2 ${activeMode === 'advanced' ? 'hidden lg:flex' : 'flex'}`}>
          <div className="flex items-center gap-3">
            {activeMode !== 'advanced' && (
              <div className="flex flex-nowrap items-center gap-2 min-w-max">
                <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
                  <button onClick={() => setWeather(weather === 'Sun' ? 'None' : 'Sun')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${weather === 'Sun' ? 'bg-orange-500/20 text-orange-400' : 'text-slate-500 hover:text-slate-300'}`}><Sun size={18} /></button>
                  <button onClick={() => setWeather(weather === 'Rain' ? 'None' : 'Rain')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${weather === 'Rain' ? 'bg-blue-500/20 text-blue-400' : 'text-slate-500 hover:text-slate-300'}`}><CloudRain size={18} /></button>
                  <button onClick={() => setWeather(weather === 'Sand' ? 'None' : 'Sand')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${weather === 'Sand' ? 'bg-yellow-700/30 text-yellow-500' : 'text-slate-500 hover:text-slate-300'}`}><CloudFog size={18} /></button>
                  <button onClick={() => setWeather(weather === 'Snow' ? 'None' : 'Snow')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${weather === 'Snow' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-500 hover:text-slate-300'}`}><Snowflake size={18} /></button>
                </div>
                <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
                  <button onClick={() => setTerrain(terrain === 'Electric' ? 'None' : 'Electric')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${terrain === 'Electric' ? 'bg-yellow-400/20 text-yellow-400' : 'text-slate-500 hover:text-slate-300'}`}><Zap size={18} /></button>
                  <button onClick={() => setTerrain(terrain === 'Grassy' ? 'None' : 'Grassy')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${terrain === 'Grassy' ? 'bg-green-500/20 text-green-400' : 'text-slate-500 hover:text-slate-300'}`}><Leaf size={18} /></button>
                  <button onClick={() => setTerrain(terrain === 'Psychic' ? 'None' : 'Psychic')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${terrain === 'Psychic' ? 'bg-pink-500/20 text-pink-400' : 'text-slate-500 hover:text-slate-300'}`}><Eye size={18} /></button>
                  <button onClick={() => setTerrain(terrain === 'Misty' ? 'None' : 'Misty')} className={`p-1.5 min-[360px]:p-2 lg:p-1.5 rounded-lg transition-colors ${terrain === 'Misty' ? 'bg-fuchsia-400/20 text-fuchsia-300' : 'text-slate-500 hover:text-slate-300'}`}><Cloud size={18} /></button>
                </div>
              </div>
            )}
            <div className="hidden lg:flex items-center gap-2 shrink-0">
              <button onClick={onFeedback} title="Feedback" className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded-full text-xs font-bold transition-all hover:scale-105">
                <MessageSquare size={14} className="text-blue-400" />
                <span className="hidden xl:inline">Feedback</span>
              </button>
              <button onClick={onSupport} title="Support" className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-full text-xs font-bold transition-all hover:scale-105">
                <Heart size={14} className="fill-rose-400" />
                <span className="hidden xl:inline">Support</span>
              </button>
            </div>
          </div>
        </div>

      </div>
    </nav>

  );
}
