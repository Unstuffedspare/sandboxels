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
