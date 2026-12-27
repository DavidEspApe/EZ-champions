import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { parseShowdown, parsedSpeciesName, exportShowdown, createDefaultPlayer, getSpriteUrl } from '../AdvancedMode';
import type { PlayerState } from '../AdvancedMode';
import { Trash2, Plus, Download, Upload, Copy, Check, RefreshCw } from 'lucide-react';
import { getTransformData } from '../core/nucleo';

export interface SavedTeam {
  id: string;
  name: string;
  members: PlayerState[];
}

export const parseShowdownTeam = (text: string) => {
  const members: Partial<PlayerState>[] = [];
  const unknown: string[] = [];
  for (const block of text.replace(/\r/g, '').split(/\n\s*\n/)) {
    // Las cabeceras de equipo de Showdown ("=== [formato] nombre ===") no son un Pokémon
    if (!block.trim() || block.trim().startsWith('===')) continue;
    const parsed = parseShowdown(block);
    if (parsed) members.push(parsed);
    else unknown.push(parsedSpeciesName(block));
  }
  return { members, unknown };
};

export const exportShowdownTeam = (team: PlayerState[]): string => {
  return team.map(p => exportShowdown(p)).join('\n\n');
};



const isModified = (p1: PlayerState, p2: PlayerState) => {
  const transform = getTransformData(p1.speciesId, p1.itemId);
  const isTransformed = transform && transform.target === p2.speciesId;
  const reverseTransform = getTransformData(p2.speciesId, p2.itemId);
  const isReverseTransformed = reverseTransform && reverseTransform.target === p1.speciesId;

  const validToggle = isTransformed || isReverseTransformed;

  if (!validToggle && p1.speciesId !== p2.speciesId) return true;
  if (!validToggle && p1.abilityId !== p2.abilityId) return true;
  if (p1.itemId !== p2.itemId) return true;
  for (let i=0; i<4; i++) {
    if (p1.moves[i] !== p2.moves[i]) return true;
  }
  const stats = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
  for (const stat of stats) {
    if (p1.evs[stat] !== p2.evs[stat]) return true;
    if (stat !== 'hp' && p1.nature[stat as keyof typeof p1.nature] !== p2.nature[stat as keyof typeof p2.nature]) return true;
  }
  return false;
};

export function TeamPanel({ 
  title, 
  team, 
  setTeam, 
  onSelectPokemon, 
  currentPlayer,
  side
}: { 
  title: string, 
  team: PlayerState[], 
  setTeam: (t: PlayerState[]) => void, 
  onSelectPokemon: (p: PlayerState) => void, 
  currentPlayer: PlayerState,
  side: 'left' | 'right'
}) {
  const [savedTeams, setSavedTeams] = useLocalStorage<SavedTeam[]>('ez-champions-saved-teams', []);
  const [isLoadOpen, setIsLoadOpen] = useState(false);
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [importText, setImportText] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const loadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (loadRef.current && !loadRef.current.contains(event.target as Node)) {
        setIsLoadOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleAddCurrent = () => {
    if (team.length < 6) {
      setTeam([...team, JSON.parse(JSON.stringify(currentPlayer))]);
      setActiveIdx(team.length);
    }
  };

  const handleRemove = (index: number) => {
    const newTeam = [...team];
    newTeam.splice(index, 1);
    setTeam(newTeam);
    if (activeIdx === index) setActiveIdx(null);
    else if (activeIdx !== null && index < activeIdx) setActiveIdx(activeIdx - 1);
  };

  const handleSaveTeam = () => {
    const baseName = saveName.trim();
    if (!baseName || team.length === 0) return;
    
    let finalName = baseName;
    let counter = 1;
    
    while (savedTeams.some(t => t.name === finalName)) {
      finalName = `${baseName} (${counter})`;
      counter++;
    }

    const newTeam: SavedTeam = {
      id: crypto.randomUUID(),
      name: finalName,
      members: team
    };
    setSavedTeams([...savedTeams, newTeam]);
    setIsSaveOpen(false);
    setSaveName('');
  };

  
  const handleUpdateSlot = (idx: number) => {
    const newTeam = [...team];
    newTeam[idx] = JSON.parse(JSON.stringify(currentPlayer));
    setTeam(newTeam);
  };

  const handleImport = () => {
    const { members, unknown } = parseShowdownTeam(importText);
    if (members.length > 0) {
      setTeam(members.slice(0, 6).map(partial => ({ ...createDefaultPlayer(partial.speciesId!), ...partial })));
      setActiveIdx(null);
      setIsImportOpen(false);
      setImportText('');
      if (unknown.length > 0) alert(`Not imported (Pokemon not recognized): ${unknown.join(', ')}`);
    } else {
      alert("Invalid Showdown format or no valid Pokemon found.");
    }
  };

  const handleExport = () => {
    const str = exportShowdownTeam(team);
    navigator.clipboard.writeText(str);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full h-fit lg:w-[180px] shrink-0 bg-slate-900 border border-slate-700 rounded-xl shadow-lg flex flex-col">
      <div className="bg-slate-800 p-2.5 border-b border-slate-700 flex flex-col gap-2.5 relative rounded-t-xl">
        <h3 className="font-black text-center text-slate-300 tracking-widest text-xs pt-0.5">{title}</h3>
        
        <div className="flex lg:flex-col gap-1 lg:gap-2.5">
        <div className="flex gap-1 flex-1">
          <button onClick={() => setIsImportOpen(true)} className="flex-1 py-2.5 lg:py-1.5 bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-400 border border-indigo-500/50 rounded flex items-center justify-center gap-1 text-[9px] font-black transition-colors" title="Import Showdown Team">
            <Download size={10} /> IMPORT
          </button>
          <button onClick={() => setIsExportOpen(true)} className="flex-1 py-2.5 lg:py-1.5 bg-fuchsia-600/20 hover:bg-fuchsia-600/40 text-fuchsia-400 border border-fuchsia-500/50 rounded flex items-center justify-center gap-1 text-[9px] font-black transition-colors" title="Export Showdown Team">
            <Upload size={10} /> EXPORT
          </button>
        </div>

        <div className="flex gap-1 flex-1">
          <div className="relative flex-1" ref={loadRef}>
            <button 
              onClick={() => setIsLoadOpen(!isLoadOpen)}
              className="w-full py-2.5 lg:py-1.5 bg-blue-600/20 hover:bg-blue-600/40 text-blue-400 border border-blue-500/50 rounded flex items-center justify-center text-[10px] font-bold transition-colors"
            >
              LOAD
            </button>
            {isLoadOpen && (
              <div className={`absolute top-full ${side === 'left' ? 'left-0' : 'right-0'} mt-2 w-48 max-h-64 bg-slate-800 border border-slate-700 rounded-lg shadow-2xl z-50 flex flex-col overflow-y-auto`}>
                <div className="p-2 border-b border-slate-700 font-bold text-[10px] text-white bg-slate-900">Saved Teams</div>
                {savedTeams.length === 0 ? (
                  <div className="p-4 text-center text-slate-500 text-[10px]">No saved teams</div>
                ) : (
                  savedTeams.map(t => (
                    <div key={t.id} className="flex justify-between items-center px-2 py-1.5 hover:bg-slate-700 border-b border-slate-700/50 group">
                      <div className="cursor-pointer flex-1 truncate text-xs text-white" onClick={() => { setTeam(t.members); setIsLoadOpen(false); setActiveIdx(null); }}>
                        {t.name}
                        <span className="text-[9px] text-slate-400 ml-1">({t.members.length})</span>
                      </div>
                      <button onClick={(e) => { e.stopPropagation(); setSavedTeams(savedTeams.filter(st => st.id !== t.id)); }} className="text-slate-500 hover:text-rose-500 p-1 pointer-coarse:p-2.5 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
          
          <button 
            onClick={() => setIsSaveOpen(true)}
            className="flex-1 py-2.5 lg:py-1.5 bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-400 border border-emerald-500/50 rounded flex items-center justify-center text-[10px] font-bold transition-colors"
          >
            SAVE
          </button>
        </div>
        </div>
      </div>

      <div className="flex-1 p-2 flex flex-row 2xl:flex-col flex-wrap justify-center 2xl:justify-start gap-2 overflow-y-auto">
        {team.map((member, idx) => {
          const isSlotActive = activeIdx === idx;
          const showsUpdate = isSlotActive && isModified(member, currentPlayer);

          return (
            <div key={idx} className="relative w-[31%] lg:w-[48%] 2xl:w-full">
              <div 
                className={`bg-slate-800 border ${isSlotActive ? 'border-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.5)]' : 'border-slate-600'} rounded-lg p-2 cursor-pointer hover:border-blue-400 transition-all group flex items-center justify-center h-16 lg:h-20 w-full relative overflow-hidden`}
                onClick={() => { setActiveIdx(idx); onSelectPokemon(member); }}
              >
                <img src={getSpriteUrl(member.speciesId)} alt="" className="max-h-full max-w-full object-contain" onError={(e) => (e.currentTarget.src = 'https://play.pokemonshowdown.com/sprites/0.png')} />
                
                {!showsUpdate && (
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleRemove(idx); }}
                    className="absolute top-1 right-1 text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 bg-slate-900 rounded-full p-1 pointer-coarse:p-2.5 shadow-md z-10"
                  >
                    <Trash2 size={10} />
                  </button>
                )}

                {showsUpdate && (
                  <button
                    onClick={(e) => { e.stopPropagation(); handleUpdateSlot(idx); }}
                    title="Update Team Slot"
                    className="absolute right-0 top-0 bottom-0 w-10 sm:w-12 bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-[-4px_0_10px_rgba(0,0,0,0.4)] z-50 transition-all animate-in fade-in slide-in-from-right-4"
                  >
                    <RefreshCw size={14} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {team.length < 6 && (
          <button 
            onClick={handleAddCurrent}
            className="bg-slate-800/50 border border-dashed border-slate-600 rounded-lg flex flex-col items-center justify-center text-slate-500 hover:text-emerald-400 hover:border-emerald-500 transition-colors h-16 lg:h-20 w-[31%] lg:w-[48%] 2xl:w-full"
          >
            <Plus size={20} />
            <span className="text-[9px] font-bold mt-1">ADD CURRENT</span>
          </button>
        )}
      </div>

      {isSaveOpen && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setIsSaveOpen(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-white mb-4">Save Team</h3>
            <input 
              type="text" 
              value={saveName}
              onChange={e => setSaveName(e.target.value)}
              placeholder="Team Name"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500 mb-4"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setIsSaveOpen(false)} className="px-4 py-2 text-slate-400 hover:text-white text-sm font-bold">Cancel</button>
              <button onClick={handleSaveTeam} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-sm">Save</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {isImportOpen && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setIsImportOpen(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-lg p-5" onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-white mb-4">Import Showdown Team</h3>
            <textarea 
              value={importText}
              onChange={e => setImportText(e.target.value)}
              placeholder="Paste Showdown format here... Multiple Pokemon should be separated by a blank line."
              className="w-full h-48 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500 mb-4 font-mono text-xs resize-none"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setIsImportOpen(false)} className="px-4 py-2 text-slate-400 hover:text-white text-sm font-bold">Cancel</button>
              <button onClick={handleImport} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold text-sm">Import</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {isExportOpen && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setIsExportOpen(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-lg p-5" onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-white mb-4">Export Showdown Team</h3>
            <textarea 
              readOnly
              value={exportShowdownTeam(team)}
              className="w-full h-48 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-300 outline-none mb-4 font-mono text-xs resize-none"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setIsExportOpen(false)} className="px-4 py-2 text-slate-400 hover:text-white text-sm font-bold">Close</button>
              <button onClick={handleExport} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold text-sm flex items-center gap-2">
                {copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Copied!' : 'Copy to Clipboard'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
