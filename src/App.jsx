import React, { useState } from "react";
import "./App.css"; // separate CSS

function App() {
  const [city, setCity] = useState("");
  const [weather, setWeather] = useState(null);

  async function getWeather() {
    if (!city) {
      alert("⚠️ Please enter a city name");
      return;
    }

    try {
      const response = await fetch(
        `http://api.weatherapi.com/v1/forecast.json?key=c899dc23801a4767a00163246251809&q=${city}&days=10&aqi=yes&alerts=no`
      );

      if (!response.ok) {
        throw new Error("Network response was not ok");
      }

      const data = await response.json();

      if (data.error) {
        alert(`❌ ${data.error.message}`);
        return;
      }

      setWeather(data);
    } catch (error) {
      console.error("Error fetching weather:", error);
      alert("Something went wrong while fetching the weather.");
    }
  }

  return (
    <div className="app">
      <div className="weather-card">
        <h1 className="app-title">🌤 Weather App</h1>

        {/* Input Section */}
        <div className="input-section">
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            type="text"
            placeholder="Enter city name"
            className="city-input"
          />
          <button onClick={getWeather} className="get-weather-btn">
            Get Weather
          </button>
        </div>

        {weather && (
          <div>
            {/* Current Weather */}
            <div className="current-weather">
              <h2>
                {weather.location.name}, {weather.location.country}
              </h2>
              <p>📍 Local Time: {weather.location.localtime}</p>
              <h3>🌡 {weather.current.temp_c}°C</h3>
              <p>💧 {weather.current.humidity}% Humidity</p>
              <p>🌬 {weather.current.wind_kph} kph Wind</p>
              <p>☁ {weather.current.condition.text}</p>
              <img
                src={
                  weather.current.condition.icon.startsWith("//")
                    ? "https:" + weather.current.condition.icon
                    : weather.current.condition.icon
                }
                alt="weather icon"
              />
            </div>

            {/* 24-Hour Forecast */}
            <h3 className="section-title">🕒 24-Hour Forecast</h3>
            <div className="forecast-container">
              {weather.forecast.forecastday[0].hour.map((hour, index) => (
                <div key={index} className="forecast-card">
                  <p>
                    {new Date(hour.time).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      hour12: true,
                    })}
                  </p>
                  <img
                    src={
                      hour.condition.icon.startsWith("//")
                        ? "https:" + hour.condition.icon
                        : hour.condition.icon
                    }
                    alt="hourly icon"
                  />
                  <p>🌡 {hour.temp_c}°C</p>
                  <p>{hour.condition.text}</p>
                </div>
              ))}
            </div>

            {/* 10-Day Forecast */}
            <h3 className="section-title">📅 10-Day Forecast</h3>
            <div className="forecast-container">
              {weather.forecast.forecastday.map((day, index) => (
                <div key={index} className="forecast-card">
                  <p>
                    {new Date(day.date).toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                  <img
                    src={
                      day.day.condition.icon.startsWith("//")
                        ? "https:" + day.day.condition.icon
                        : day.day.condition.icon
                    }
                    alt="forecast icon"
                  />
                  <p>
                    🌡 {day.day.maxtemp_c}° / {day.day.mintemp_c}°
                  </p>
                  <p>{day.day.condition.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
