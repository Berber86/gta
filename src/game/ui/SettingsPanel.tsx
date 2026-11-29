import { useCallback } from "react";
import { useGame } from "../store";
import { useSettings } from "../settings/store";
import { VEHICLE_COLORS, type CameraMode, type GraphicsMode, type SpeedUnit } from "../settings/preferences";
import { Modal } from "./Modal";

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
            <p>Качество можно изменить без перезапуска игры.</p>
          </div>
          <label className="settings-row">
            <span>Графика</span>
            <select value={preferences.graphics} onChange={(event) => setPreference("graphics", event.target.value as GraphicsMode)}>
              <option value="auto">Автоматически</option>
              <option value="high">Высокая</option>
              <option value="performance">Производительность</option>
            </select>
          </label>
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
