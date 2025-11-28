
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useState } from 'react';
import { Cloud, Sun, CloudRain, CloudSnow, CloudLightning, Wind } from 'lucide-react';

interface WeatherData {
    temp: number;
    code: number;
}

const WeatherChannel: React.FC = () => {
    const [weather, setWeather] = useState<WeatherData | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchWeather = async (lat: number, lon: number) => {
            try {
                // Open-Meteo: Free, no key required
                const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`);
                const data = await res.json();
                if (data.current_weather) {
                    setWeather({
                        temp: data.current_weather.temperature,
                        code: data.current_weather.weathercode
                    });
                }
            } catch (e) {
                console.error("Weather fetch failed", e);
            } finally {
                setLoading(false);
            }
        };

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => fetchWeather(pos.coords.latitude, pos.coords.longitude),
                () => setLoading(false) // Error/Deny
            );
        } else {
            setLoading(false);
        }
    }, []);

    const getWeatherIcon = (code: number) => {
        // WMO Weather interpretation codes
        if (code === 0 || code === 1) return <Sun className="text-yellow-400 drop-shadow-md" size={60} strokeWidth={2.5} />;
        if (code === 2 || code === 3) return <Cloud className="text-gray-100 drop-shadow-md" size={60} strokeWidth={2.5} fill="white" />;
        if ([45, 48].includes(code)) return <Wind className="text-blue-200 drop-shadow-md" size={60} strokeWidth={2.5} />;
        if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return <CloudRain className="text-blue-400 drop-shadow-md" size={60} strokeWidth={2.5} />;
        if ([71, 73, 75, 77, 85, 86].includes(code)) return <CloudSnow className="text-white drop-shadow-md" size={60} strokeWidth={2.5} />;
        if ([95, 96, 99].includes(code)) return <CloudLightning className="text-purple-400 drop-shadow-md" size={60} strokeWidth={2.5} />;
        return <Sun className="text-yellow-400" size={60} />;
    };

    return (
        <div className="flex flex-col items-center justify-center h-full w-full bg-gradient-to-b from-[#66aaff] to-[#4488dd] relative overflow-hidden">
             {/* Gloss overlay specific to this channel */}
            <div className="absolute inset-x-0 top-0 h-1/2 bg-white opacity-20 rounded-t-lg pointer-events-none"></div>
            
            <div className="absolute top-2 left-3 text-white font-bold text-xs opacity-80 tracking-widest uppercase">Weather</div>
            
            {loading ? (
                <div className="w-8 h-8 border-4 border-white/30 border-t-white rounded-full animate-spin"></div>
            ) : weather ? (
                <>
                    <div className="animate-[pulse_4s_infinite]">
                        {getWeatherIcon(weather.code)}
                    </div>
                    <div className="mt-2 text-4xl font-black text-white drop-shadow-lg tracking-tighter">
                        {Math.round(weather.temp)}°
                    </div>
                </>
            ) : (
                 // Fallback if geo denied
                 <div className="flex flex-col items-center opacity-50">
                     <Sun size={40} className="text-white mb-2" />
                     <span className="text-white text-xs font-bold">No Signal</span>
                 </div>
            )}
        </div>
    );
};

export default WeatherChannel;
