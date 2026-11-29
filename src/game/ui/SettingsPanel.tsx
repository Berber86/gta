import { useCallback } from "react";
import { useGame } from "../store";
import { useSettings } from "../settings/store";
import { VEHICLE_COLORS, type CameraMode, type GraphicsMode, type SpeedUnit } from "../settings/preferences";
import { Modal } from "./Modal";
import type { ResolutionMode } from "../performance/quality";
import { TIME_OPTIONS, type TimeOfDay, type WeatherMode } from "../graphics/atmosphere";
import { resolveTier, tierSummary } from "../performance/qualityProfile";

export function SettingsPanel() {
  const close = useCallback(() => useGame.getState().setSettingsOpen(false), []);
  const preferences = useSettings((state) => state.preferences);
  const setPreference = useSettings((state) => state.setPreference);
  const reset = useSettings((state) => state.resetPreferences);
  return (
    <Modal title="Настройки" subtitle="Игра под ваши предпочтения" onClose={close} className="settings-modal">
      <div className="settings-content">
        <section className="settings-section">
          <div>
            <h3>Изображение</h3>
            <p>Качество можно изменить без перезапуска игры. Игра не меняет выбранный уровень сама, даже если начнёт тормозить.</p>
          </div>
          <label className="settings-row">
            <span>Графика</span>
            <select value={preferences.graphics} onChange={(event) => setPreference("graphics", event.target.value as GraphicsMode)}>
              <option value="high">Высокая</option>
              <option value="medium">Средняя</option>
              <option value="performance">Производительность</option>
            </select>
          </label>
          <p className="weather-description" data-testid="graphics-summary">{tierSummary(resolveTier(preferences.graphics))}</p>
          <label className="settings-row">
            <span>Чёткость</span>
            <select value={preferences.resolution} onChange={(event) => setPreference("resolution", event.target.value as ResolutionMode)}>
              <option value="balanced">Сбалансированная</option>
              <option value="sharp">Чёткая</option>
              <option value="maximum">Максимальная</option>
            </select>
          </label>
          <p className="weather-description">Более высокая чёткость увеличивает нагрузку. Разрешение не снижается автоматически при низком FPS: на телефоне оно ограничено бюджетом пикселей выбранного уровня графики, и это значение не меняется во время игры.</p>
          <label className="settings-row">
            <span>Время суток</span>
            <select value={preferences.timeOfDay} onChange={(event) => setPreference("timeOfDay", event.target.value as TimeOfDay)}>
              {TIME_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <label className="settings-row">
            <span>Погода</span>
            <select value={preferences.weather} onChange={(event) => setPreference("weather", event.target.value as WeatherMode)}>
              <option value="clear">Ясно</option>
              <option value="rain">Дождь</option>
            </select>
          </label>
          <p className="weather-description">{TIME_OPTIONS.find((option) => option.id === preferences.timeOfDay)?.description}</p>
          <label className="settings-row">
            <span>Счётчик FPS</span>
            <input type="checkbox" checked={preferences.showFps} onChange={(event) => setPreference("showFps", event.target.checked)} />
          </label>
        </section>
        <section className="settings-section">
          <div>
            <h3>Управление и камера</h3>
            <p>Изменения действуют сразу и сохраняются на устройстве.</p>
          </div>
          <label className="settings-row">
            <span>Камера</span>
            <select value={preferences.camera} onChange={(event) => setPreference("camera", event.target.value as CameraMode)}>
              <option value="near">Близко</option>
              <option value="standard">Обычная</option>
              <option value="far">Далеко</option>
            </select>
          </label>
          <label className="settings-row">
            <span>Чувствительность руля <small>{Math.round(preferences.steering * 100)}%</small></span>
            <input type="range" min="0.6" max="1.4" step="0.1" value={preferences.steering} onChange={(event) => setPreference("steering", Number(event.target.value))} />
          </label>
          <label className="settings-row">
            <span>Скорость</span>
            <select value={preferences.unit} onChange={(event) => setPreference("unit", event.target.value as SpeedUnit)}>
              <option value="kmh">км/ч</option>
              <option value="mph">миль/ч</option>
            </select>
          </label>
          <label className="settings-row">
            <span>Экранные кнопки</span>
            <input type="checkbox" checked={preferences.showTouchControls} onChange={(event) => setPreference("showTouchControls", event.target.checked)} />
          </label>
        </section>
        <section className="settings-section">
          <div>
            <h3>Цвет автомобиля</h3>
            <p>Выберите цвет кузова.</p>
          </div>
          <div className="color-options" role="group" aria-label="Цвет автомобиля">
            {VEHICLE_COLORS.map((color) => (
              <button
                key={color.value}
                className={`color-option ${preferences.vehicleColor === color.value ? "is-selected" : ""}`}
                style={{ backgroundColor: color.value }}
                aria-label={color.label}
                aria-pressed={preferences.vehicleColor === color.value}
                title={color.label}
                onClick={() => setPreference("vehicleColor", color.value)}
              />
            ))}
          </div>
        </section>
        <div className="game-actions">
          <button className="game-primary" onClick={close}>Готово</button>
          <button className="game-secondary" onClick={reset}>Сбросить настройки</button>
        </div>
      </div>
    </Modal>
  );
}
