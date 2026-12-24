'use client';

import { useEffect, useState } from 'react';
import { Activity, TrendingUp, AlertTriangle, Layers, Waves, RefreshCw, Search, MapPin } from 'lucide-react';
import { useAppInitialization } from '../hooks/useAppInitialization';
import { useEarthquakeStore, useFilteredEarthquakes, useEarthquakeStats, EarthquakeEvent } from '../store/earthquakeStore';
import apiService from '../services/apiService';
import ParallaxBackground from './components/ParallaxBackground';
import StatCard from './components/StatCard';
import FilterPanel from './components/FilterPanel';
import LatestNearMeBanner from './components/LatestNearMeBanner';
import PushNotificationsCard from './components/PushNotificationsCard';
import { EarthquakeCard } from './components/EarthquakeCard';
import { EarthquakeDetails } from './components/EarthquakeDetails';
import ConnectionStatus from './components/ConnectionStatus';
import Link from 'next/link';
import { truncateMagnitude } from '../utils/format';

export default function Home() {
  const { isConnecting } = useAppInitialization();
  const filteredEarthquakes = useFilteredEarthquakes();
  const stats = useEarthquakeStats();
  const { earthquakes, isLoading, error, setEarthquakes, setLoading, setError } = useEarthquakeStore();
  const [selectedEarthquake, setSelectedEarthquake] = useState<EarthquakeEvent | null>(null);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [notificationState, setNotificationState] = useState<{
    permission: NotificationPermission | 'default';
    country: string | null;
  }>({ permission: 'default', country: null });


  const handleRefresh = async () => {
    setIsRefreshing(true);
    setLoading(true);
    setError(null);
    try {
      const data = await apiService.getRecentEarthquakes(100);
      setEarthquakes(data);
    } catch (err: any) {
      console.error('Failed to refresh earthquakes:', err);
      setError('Failed to fetch earthquake data. Please check connection and try again.');
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  if (isConnecting) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 relative overflow-hidden text-white">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl animate-pulse delay-1000" />
        
        <div className="relative z-10 text-center p-8 rounded-2xl bg-slate-900/50 border border-slate-800 backdrop-blur-xl">
          <div className="relative w-16 h-16 mx-auto mb-6">
            <div className="absolute inset-0 border-4 border-slate-700 rounded-full" />
            <div className="absolute inset-0 border-4 border-blue-500 rounded-full border-t-transparent animate-spin" />
            <Activity className="absolute inset-0 m-auto w-6 h-6 text-blue-500 animate-pulse" />
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Initializing System</h2>
          <p className="text-slate-400">Connecting to global earthquake network...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 selection:bg-cyan-500/30 relative">
      <ParallaxBackground />

      <div className="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-md border-b border-slate-800/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            <div className="flex items-center gap-4">
              <div className="relative group cursor-pointer">
                <div className="absolute inset-0 bg-cyan-500/20 rounded-xl blur-lg group-hover:blur-xl transition-all duration-300" />
                <div className="relative w-12 h-12 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform duration-300">
                  <Activity className="w-7 h-7 text-white" />
                </div>
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  Earthquake Monitor
                </h1>
                <p className="text-xs text-cyan-400 font-medium tracking-wider uppercase">
                  Real-time Global Detection
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <ConnectionStatus />
              
              <Link 
                href="/earthquakes/search"
                className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                title="Advanced Search"
              >
                <Search className="w-5 h-5" />
              </Link>

              <button 
                onClick={handleRefresh}
                disabled={isRefreshing || isLoading}
                className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors disabled:opacity-50"
                title="Refresh Earthquakes"
              >
                <RefreshCw className={`w-5 h-5 ${isRefreshing || isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard
            title="Total Events"
            value={stats.total}
            icon={Activity}
            color="blue"
            delay={0}
          />
          <StatCard
            title="Significant"
            value={stats.significant}
            icon={AlertTriangle}
            color="orange"
            delay={100}
          />
          <StatCard
            title="Max Magnitude"
            value={truncateMagnitude(stats.maxMagnitude)}
            icon={TrendingUp}
            color="red"
            delay={200}
          />
          <StatCard
            title="Avg Depth"
            value={`${stats.avgDepth.toFixed(1)}km`}
            icon={Layers}
            color="purple"
            delay={300}
          />
          <StatCard
            title="Tsunami Warnings"
            value={stats.tsunamiCount}
            icon={Waves}
            color="cyan"
            delay={400}
          />
        </div>

        <div className="flex flex-col lg:flex-row gap-8">
          <div className="w-full lg:w-80 flex-shrink-0">
            <div className="sticky top-24 space-y-6">
              <FilterPanel />
              
              <PushNotificationsCard />
            </div>
          </div>

          <div className="flex-1 space-y-6">
            <LatestNearMeBanner />

            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white flex items-center gap-3">
                Recent Earthquakes
                <span className="px-3 py-1 bg-slate-800 rounded-full text-sm text-slate-400 font-normal">
                  {filteredEarthquakes.length} events
                </span>
              </h2>
            </div>

            {error ? (
              <div className="p-8 rounded-xl bg-red-500/10 border border-red-500/20 text-center space-y-4">
                <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
                <p className="text-red-300 font-medium">{error}</p>
                <button
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2"
                >
                  <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  Retry Connection
                </button>
              </div>
            ) : isLoading && earthquakes.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="h-48 bg-slate-800/50 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filteredEarthquakes.length === 0 ? (
              <div className="p-12 rounded-xl bg-slate-900/50 border border-slate-800 text-center space-y-3">
                <Waves className="w-12 h-12 text-slate-500 mx-auto" />
                <h3 className="text-lg font-semibold text-white">No Earthquakes Found</h3>
                <p className="text-slate-400 text-sm max-w-md mx-auto">
                  No earthquake events match your current filter settings, or no recent events were found.
                </p>
                <button
                  onClick={handleRefresh}
                  disabled={isRefreshing}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-sm transition-colors inline-flex items-center gap-2"
                >
                  <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  Refresh Feed
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredEarthquakes.map((earthquake, index) => (
                  <EarthquakeCard
                    key={earthquake.id}
                    earthquake={earthquake}
                    index={index}
                    onSelect={setSelectedEarthquake}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {selectedEarthquake && (
        <EarthquakeDetails
          earthquake={selectedEarthquake}
          onClose={() => setSelectedEarthquake(null)}
        />
      )}
    </div>
  );
}
