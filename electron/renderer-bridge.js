/**
 * Electron Renderer Bridge
 *
 * Hooks into Sandboxels' existing global functions to use native OS features
 * when running inside Electron. Loaded via <script> tag only when electronAPI
 * is detected.
 */
(function () {
  'use strict';

  const api = window.electronAPI;
  if (!api || !api.isElectron) return;

  // Wait for the game to finish loading before hooking
  window.addEventListener('load', function () {
    // Give the game's own onload a tick to finish initializing
    setTimeout(initElectronBridge, 100);
  });

  // --- Custom Title Bar for Linux ---
  if (api.platform === 'linux') {
    injectCustomTitleBar();
  }

  async function injectCustomTitleBar() {
    var isMaximized = await api.windowIsMaximized();

    // SVG icons for window controls
    var minimizeIcon = '<svg width="12" height="12" viewBox="0 0 12 12"><rect x="1" y="5.5" width="10" height="1" fill="currentColor"/></svg>';
    var maximizeIcon = '<svg width="12" height="12" viewBox="0 0 12 12"><rect x="1.5" y="1.5" width="9" height="9" stroke="currentColor" stroke-width="1" fill="none"/></svg>';
    var restoreIcon = '<svg width="12" height="12" viewBox="0 0 12 12"><rect x="3.5" y="1" width="7.5" height="7.5" stroke="currentColor" stroke-width="1" fill="none"/><rect x="1" y="3.5" width="7.5" height="7.5" stroke="currentColor" stroke-width="1" fill="#1a1a2e"/></svg>';
    var closeIcon = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 2 L10 10 M10 2 L2 10" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>';

    // Create the title bar element
    var titleBar = document.createElement('div');
    titleBar.id = 'electron-title-bar';
    titleBar.innerHTML =
      '<div class="etb-drag-region">' +
        '<span class="etb-title">Sandboxels</span>' +
      '</div>' +
      '<div class="etb-controls">' +
        '<button class="etb-btn etb-minimize" title="Minimize">' + minimizeIcon + '</button>' +
        '<button class="etb-btn etb-maximize" title="Maximize">' + (isMaximized ? restoreIcon : maximizeIcon) + '</button>' +
        '<button class="etb-btn etb-close" title="Close">' + closeIcon + '</button>' +
      '</div>';

    // Inject styles
    var style = document.createElement('style');
    style.textContent =
      '#electron-title-bar {' +
        'display: flex;' +
        'align-items: center;' +
        'justify-content: space-between;' +
        'height: 32px;' +
        'background: #0f0f17;' +
        'color: #c0c0c8;' +
        'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;' +
        'font-size: 12px;' +
        'position: fixed;' +
        'top: 0;' +
        'left: 0;' +
        'right: 0;' +
        'z-index: 99999;' +
        '-webkit-app-region: drag;' +
        'user-select: none;' +
      '}' +
      '#electron-title-bar .etb-drag-region {' +
        'flex: 1;' +
        'padding-left: 10px;' +
        'overflow: hidden;' +
        'white-space: nowrap;' +
        'text-overflow: ellipsis;' +
      '}' +
      '#electron-title-bar .etb-title {' +
        'opacity: 0.7;' +
      '}' +
      '#electron-title-bar .etb-controls {' +
        'display: flex;' +
        '-webkit-app-region: no-drag;' +
      '}' +
      '#electron-title-bar .etb-btn {' +
        'width: 46px;' +
        'height: 32px;' +
        'border: none;' +
        'background: transparent;' +
        'color: #c0c0c8;' +
        'display: flex;' +
        'align-items: center;' +
        'justify-content: center;' +
        'cursor: pointer;' +
        'outline: none;' +
        '-webkit-app-region: no-drag;' +
      '}' +
      '#electron-title-bar .etb-btn:hover {' +
        'background: rgba(255,255,255,0.1);' +
      '}' +
      '#electron-title-bar .etb-close:hover {' +
        'background: #e81123;' +
        'color: #fff;' +
      '}' +
      'body.electron-linux-titlebar {' +
        'padding-top: 32px !important;' +
      '}';

    document.head.appendChild(style);
    document.body.insertBefore(titleBar, document.body.firstChild);
    document.body.classList.add('electron-linux-titlebar');

    // Wire up controls
    titleBar.querySelector('.etb-minimize').addEventListener('click', function () {
      api.windowMinimize();
    });
    titleBar.querySelector('.etb-maximize').addEventListener('click', function () {
      api.windowMaximize();
    });
    titleBar.querySelector('.etb-close').addEventListener('click', function () {
      api.windowClose();
    });

    // Update maximize/restore button on state change
    api.onWindowMaximizedChange(function (maximized) {
      var btn = titleBar.querySelector('.etb-maximize');
      btn.innerHTML = maximized ? restoreIcon : maximizeIcon;
      btn.title = maximized ? 'Restore' : 'Maximize';
    });

    // Update title text when the window title changes
    var titleSpan = titleBar.querySelector('.etb-title');
    var observer = new MutationObserver(function () {
      titleSpan.textContent = document.title || 'Sandboxels';
    });
    observer.observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
  }

  function initElectronBridge() {
    // --- Override Save-to-File ---
    // The game's confirmSave() calls the file-save path when savingState.slot is null.
    // We patch the global saveToFile / confirmSave flow so that when saving to file,
    // the native dialog is used instead of the <a download> hack.

    // Store reference to original confirmSave
    if (typeof window.confirmSave === 'function') {
      const originalConfirmSave = window.confirmSave;
      window.confirmSave = function (confirmed) {
        if (typeof savingState !== 'undefined' && savingState && savingState.slot === null) {
          // File save path — use native dialog
          if (confirmed === undefined) confirmed = 0;
          // Call original for validation/overwrite prompts
          // but intercept the final file write
          electronSaveToFile();
        } else {
          // Slot save — use original behavior (localStorage)
          originalConfirmSave.call(this, confirmed);
        }
      };
    }

    async function electronSaveToFile() {
      try {
        var saveName =
          document.getElementById('saveName').value ||
          (typeof currentSaveData !== 'undefined' && currentSaveData.name) ||
          'sandboxels-save';
        var config = { name: saveName };

        var saveAuthorEl = document.getElementById('saveAuthor');
        if (saveAuthorEl && saveAuthorEl.value) config.author = saveAuthorEl.value;

        var saveDescEl = document.getElementById('saveDesc');
        if (saveDescEl && saveDescEl.value) config.desc = saveDescEl.value;

        // Gather tags
        var tagElements = document.querySelectorAll('#saveTags .toggleInput[state="1"]');
        if (tagElements.length > 0) {
          config.tags = [];
          tagElements.forEach(function (el) {
            config.tags.push(parseInt(el.getAttribute('data-tag')));
          });
        }

        var save = generateSave(undefined, config);
        var data = JSON.stringify(save);

        var result = await api.saveFile(data, saveName + '.sbxls');
        if (!result.canceled) {
          if (typeof logMessage === 'function') {
            logMessage('Saved to ' + result.filePath);
          }
        }
        if (typeof closeMenu === 'function') closeMenu();

        // Update current save data
        if (typeof currentSaveData !== 'undefined' && currentSaveData) {
          currentSaveData.name = saveName;
          if (saveAuthorEl) currentSaveData.author = saveAuthorEl.value;
          if (saveDescEl) currentSaveData.desc = saveDescEl.value;
        }
      } catch (err) {
        console.error('Electron save failed:', err);
      }
    }

    // --- Override Load-from-File ---
    if (typeof window.loadFromFile === 'function') {
      window.loadFromFile = async function () {
        try {
          var result = await api.loadFile();
          if (!result.canceled && result.content) {
            if (typeof lastSaveJSON !== 'undefined') {
              lastSaveJSON = result.content;
            }
            loadSave(JSON.parse(result.content));
            if (typeof currentSaveData !== 'undefined' && currentSaveData) {
              currentSaveData.filename = result.filePath;
            }
            if (typeof closeMenu === 'function') closeMenu();
            if (typeof logMessage === 'function') {
              logMessage('Loaded from ' + result.filePath);
            }
          }
        } catch (err) {
          console.error('Electron load failed:', err);
        }
      };
    }

    // --- Override Screenshot ---
    // The game's keybind for 'C' calls generateScreenshot() and does an <a download> hack.
    // Patch the keybind to use native save dialog instead.
    if (typeof keybinds !== 'undefined' && keybinds['KeyC']) {
      keybinds['KeyC'] = async function () {
        try {
          var png = generateScreenshot();
          var defaultName =
            (typeof currentSaveData !== 'undefined' && currentSaveData && currentSaveData.name
              ? currentSaveData.name
              : 'sandboxels-screenshot') + '.png';
          var result = await api.saveScreenshot(png, defaultName);
          if (!result.canceled && typeof logMessage === 'function') {
            logMessage('Screenshot saved to ' + result.filePath);
          }
        } catch (err) {
          console.error('Electron screenshot failed:', err);
        }
      };
    }

    // --- Menu Event Handlers ---

    api.onMenuSaveFile(function () {
      if (typeof saveToFile === 'function') saveToFile();
    });

    api.onMenuLoadFile(function () {
      if (typeof loadFromFile === 'function') loadFromFile();
    });

    api.onMenuSaveScreenshot(async function () {
      if (typeof keybinds !== 'undefined' && keybinds['KeyC']) {
        keybinds['KeyC']();
      }
    });

    api.onMenuReset(function () {
      if (typeof resetPrompt === 'function') {
        resetPrompt();
      } else if (typeof resetAll === 'function') {
        resetAll();
      }
    });

    api.onMenuTogglePause(function () {
      if (typeof paused !== 'undefined') {
        if (typeof manualPaused !== 'undefined') {
          manualPaused = !manualPaused;
          paused = manualPaused;
        } else {
          paused = !paused;
        }
        // Update pause button text if it exists
        var pauseBtn = document.getElementById('pauseButton');
        if (pauseBtn) {
          pauseBtn.textContent = paused ? 'Play' : 'Pause';
        }
      }
    });

    api.onMenuStepFrame(function () {
      if (typeof paused !== 'undefined' && typeof tick === 'function') {
        if (!paused) {
          paused = true;
          manualPaused = true;
        }
        tick();
      }
    });

    api.onMenuBrushSize(function (delta) {
      if (typeof mouseSize !== 'undefined') {
        mouseSize = Math.max(0, mouseSize + delta);
      }
    });

    api.onMenuShowMods(function () {
      if (typeof showModManager === 'function') showModManager();
    });

    api.onMenuLoadModFile(async function () {
      try {
        var result = await api.loadModFile();
        if (!result.canceled && result.mods) {
          result.mods.forEach(function (mod) {
            var script = document.createElement('script');
            script.textContent = mod.content;
            document.head.appendChild(script);
            if (typeof logMessage === 'function') {
              logMessage('Loaded mod: ' + mod.name);
            }
            // Track in loaded mods list
            if (typeof loadedMods !== 'undefined') {
              loadedMods.push(mod.name);
            }
            if (typeof checkDependents === 'function') {
              checkDependents(mod.name);
            }
          });
        }
      } catch (err) {
        console.error('Electron mod load failed:', err);
      }
    });

    // --- Window Title Updates ---
    // Update title when save is loaded
    function updateTitle() {
      var title = 'Sandboxels';
      if (typeof currentSaveData !== 'undefined' && currentSaveData && currentSaveData.name) {
        title = currentSaveData.name + ' — Sandboxels';
      }
      api.setTitle(title);
    }

    // Poll for title updates (simple approach that works with the monolith)
    setInterval(updateTitle, 2000);

    console.log('[Electron] Native bridge initialized');
  }
})();
