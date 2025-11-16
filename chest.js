// ==UserScript==
// @name         sdhdhdsfhfdsih
// @namespace    https://chapatiz.fr/tchat
// @version      1.4
// @description  Advanced chest detection with enhanced PIXI manipulation
// @author       rogacienne123 (enhanced)
// @match        https://www.chapatiz.com/tchat/
// @match        https://*.chapatiz.com/tchat*
// @icon         https://01static.chapatiz.com/fr/rarity/gem_7.png
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // Charger la configuration depuis localStorage
    let config = {
        showRadar: true,
        radarSize: 200,
        radarOpacity: 0.8,
        advancedDetection: true,
        manipulatePIXI: true,
        enhancedTracking: true
    };

    // Fonction pour charger la configuration sauvegardée
    function loadConfig() {
        try {
            const savedConfig = localStorage.getItem('chestDetectorConfig');
            if (savedConfig) {
                const parsedConfig = JSON.parse(savedConfig);
                // Fusionner avec les valeurs par défaut pour gérer les nouvelles propriétés
                config = { ...config, ...parsedConfig };
            }
        } catch (error) {
            console.warn('Erreur lors du chargement de la configuration:', error);
        }
    }

    // Fonction pour sauvegarder la configuration
    function saveConfig() {
        try {
            localStorage.setItem('chestDetectorConfig', JSON.stringify(config));
        } catch (error) {
            console.warn('Erreur lors de la sauvegarde de la configuration:', error);
        }
    }

    let detectedChests = []; // Stocke les coffres déjà détectés
    let notificationActive = false; // Pour contrôler l'affichage du popup
    let lastKnownChestCount = 0; // Pour tracker les changements de nombre de coffres

    // Fonctions utilitaires primaires améliorées
    function getGameState() {
        try {
            // Méthode principale
            return window.PIXI.Ticker.system._head.next.context.eventData.target.firstPlayer.map;
        } catch (error) {
            // Méthode alternative
            try {
                return window.PIXI.Ticker.system._head.next.context.renderer._lastObjectRendered.children[0].mapRenderer;
            } catch (e) {
                console.warn("Méthode alternative de détection échouée", e);
                return null;
            }
        }
    }

    // Fonction explorateur pour trouver le chemin vers le joueur
    function findPlayerPath() {
        // Plusieurs chemins possibles pour accéder au joueur
        const possiblePaths = [
            {
                getter: () => window.PIXI?.Ticker?.system?._head?.next?.context?.eventData?.target?.firstPlayer,
                type: "firstPlayer direct"
            },
            {
                getter: () => window.PIXI?.Ticker?.system?._head?.next?.context?.renderer?._lastObjectRendered?.children?.[0]?.firstPlayer,
                type: "firstPlayer via renderer"
            },
            {
                getter: () => window.PIXI?.Ticker?.system?._head?.next?.context?.renderer?._lastObjectRendered?.children?.[0]?.mapRenderer?.players?.[0],
                type: "players via renderer"
            }
        ];

        // Essayer chaque chemin et retourner le premier qui fonctionne
        for (const path of possiblePaths) {
            try {
                const result = path.getter();
                if (result) {
                    return { result, type: path.type };
                }
            } catch (error) {
                console.log(`Chemin ${path.type} non disponible:`, error.message);
            }
        }

        return { result: null, type: null };
    }

    // Fonction améliorée pour obtenir la position du joueur, avec support de divers formats
    function getPlayerPosition() {
        const { result: player, type } = findPlayerPath();

        if (!player) {
            return null;
        }

        // Différentes méthodes pour extraire les coordonnées selon le type d'objet trouvé
        try {
            // Cas 1: Le joueur a une propriété 'tile' directe
            if (player.tile && typeof player.tile.x === 'number' && typeof player.tile.y === 'number') {
                return {
                    tileX: player.tile.x,
                    tileY: player.tile.y,
                    pixelX: player.tile.x * 32 + 16,
                    pixelY: player.tile.y * 32 + 16,
                    source: `${type}.tile`
                };
            }

            // Cas 2: Le joueur a des coordonnées x/y directes (en pixels)
            if (typeof player.x === 'number' && typeof player.y === 'number') {
                return {
                    tileX: Math.floor(player.x / 32),
                    tileY: Math.floor(player.y / 32),
                    pixelX: player.x,
                    pixelY: player.y,
                    source: `${type}.xy`
                };
            }

            // Cas 3: Le joueur a un objet 'char' avec x/y
            if (player.char && typeof player.char.x === 'number' && typeof player.char.y === 'number') {
                return {
                    tileX: Math.floor(player.char.x / 32),
                    tileY: Math.floor(player.char.y / 32),
                    pixelX: player.char.x,
                    pixelY: player.char.y,
                    source: `${type}.char`
                };
            }

            // Cas 4: Le joueur a une propriété transform
            if (player.transform && player.transform.position) {
                const pos = player.transform.position;
                if (typeof pos.x === 'number' && typeof pos.y === 'number') {
                    return {
                        tileX: Math.floor(pos.x / 32),
                        tileY: Math.floor(pos.y / 32),
                        pixelX: pos.x,
                        pixelY: pos.y,
                        source: `${type}.transform.position`
                    };
                }
            }
        } catch (error) {
            console.warn("Erreur lors de l'extraction des coordonnées:", error);
        }

        return null;
    }

    // Vérifier si un coffre a déjà été détecté (amélioration avec les coordonnées de tuile)
    function isChestAlreadyDetected(position) {
        // Convertir la position en coordonnées de tuile
        const tileX = Math.floor(position.x / 32);
        const tileY = Math.floor(position.y / 32);

        return detectedChests.some(chest => {
            const chestTileX = Math.floor(chest.x / 32);
            const chestTileY = Math.floor(chest.y / 32);
            return chestTileX === tileX && chestTileY === tileY;
        });
    }

    // Fonction améliorée pour détecter les coffres avec plusieurs stratégies
    function detectChests() {
        const gameState = getGameState();
        if (!gameState) return null;

        let chestDetected = false;
        let detectionInfo = {
            count: 0,
            positions: [],
            newChests: false // Indique s'il y a de nouveaux coffres
        };

        try {
            // Stratégie 1: Détection par la couche de coffres
            const chestLayer = gameState.mapRenderer ? gameState.mapRenderer.chestLayer : gameState.chestLayer;

            if (chestLayer?.children?.length > 0) {
                let newChestFound = false;
                let currentChests = [];

                chestLayer.children.forEach(chest => {
                    const position = {
                        x: chest.transform.localTransform.tx,
                        y: chest.transform.localTransform.ty,
                        width: chest.width || 32,
                        height: chest.height || 96
                    };

                    currentChests.push(position);

                    // Vérifier si ce coffre est nouveau
                    if (!isChestAlreadyDetected(position)) {
                        detectionInfo.positions.push(position);
                        detectedChests.push(position); // Marquer comme détecté
                        newChestFound = true;
                    }
                });

                // Auto-réinitialisation si le nombre de coffres a changé
                if (lastKnownChestCount > 0 && chestLayer.children.length < lastKnownChestCount) {
                    // Un coffre a disparu (probablement collecté)
                    // On réinitialise pour ne garder que les coffres actuellement présents
                    detectedChests = [...currentChests];
                    detectionInfo.positions = [...currentChests];
                    newChestFound = true;
                }

                lastKnownChestCount = chestLayer.children.length;
                detectionInfo.count = currentChests.length;
                detectionInfo.newChests = newChestFound;
                chestDetected = detectionInfo.count > 0;
            } else {
                // Aucun coffre visible, réinitialiser
                if (lastKnownChestCount > 0) {
                    resetDetection();
                    lastKnownChestCount = 0;
                }
            }

            // Stratégies supplémentaires pour la détection, même sans positions précises
            if (!chestDetected && gameState.mapRenderer?.map?.tileSets) {
                for (const key in gameState.mapRenderer.map.tileSets) {
                    const tileSet = gameState.mapRenderer.map.tileSets[key];
                    if (tileSet?.chapaloot?.imageSource?.includes('chest') ||
                        (tileSet?.imageSource && typeof tileSet.imageSource === 'string' && tileSet.imageSource.includes('chest'))) {
                        chestDetected = true;
                        break;
                    }
                }
            }

            // Manipulation PIXI avancée pour améliorer la détection
            if (config.manipulatePIXI && chestLayer && config.advancedDetection) {
                enhancePIXILayer(chestLayer);
            }
        } catch (error) {
            console.error("Erreur lors de la détection améliorée:", error);
        }

        return chestDetected ? detectionInfo : null;
    }

    // Nouvelle fonction pour manipuler la couche PIXI
    function enhancePIXILayer(chestLayer) {
        try {
            // Forcer la visibilité et le rendu
            chestLayer.renderable = true;
            chestLayer.visible = true;

            // Réinitialiser les bornes pour forcer un recalcul
            chestLayer._bounds = {"minX":null,"minY":null,"maxX":null,"maxY":null,"rect":null,"updateID":-1};
            chestLayer._boundsID = Date.now(); // Utiliser un timestamp unique

            // Optimiser pour le BatchRenderer
            chestLayer.pluginName = "batch";

            // Manipuler l'ancre
            if (chestLayer._anchor && chestLayer._anchor.cb) {
                chestLayer._anchor.cb = function() {
                    this._transformID = -1;
                    this._transformTrimmedID = -1;
                };
            }

            // Désactiver le tri mais marquer comme nécessitant un tri (paradoxal mais efficace)
            chestLayer.sortableChildren = false;
            chestLayer.sortDirty = true;

            // Réinitialiser la teinte
            chestLayer._cachedTint = 16777215; // Blanc pur (0xFFFFFF)

            // Forcer une mise à jour globale
            if (chestLayer.cacheAsBitmap) {
                chestLayer.cacheAsBitmap = false;
                setTimeout(() => {
                    chestLayer.cacheAsBitmap = true;
                }, 100);
            }
        } catch (e) {
            console.warn("Manipulation PIXI avancée échouée", e);
        }
    }

    // Fonctions d'interface utilisateur améliorées
    function showNotification(message, permanent = false) {
        // Si une notification est déjà active et qu'on demande une permanente, on ignore
        if (notificationActive && permanent) return;

        // Supprimer les notifications existantes si on ne veut pas une notification permanente
        if (!permanent) {
            document.querySelectorAll('.chest-notification').forEach(el => el.remove());
        }

        const notification = document.createElement('div');
        notification.className = 'chest-notification';
        notification.textContent = message;
        document.body.appendChild(notification);

        // Marquer la notification comme active
        notificationActive = true;

        // Si la notification n'est pas permanente, la supprimer après un délai
        if (!permanent) {
            setTimeout(() => {
                notification.remove();
                notificationActive = false;
            }, 3000);
        }
    }

    function updateRadar(radar, positions) {
        radar.querySelectorAll('.chest-dot').forEach(el => el.remove());

        const playerPos = getPlayerPosition();
        if (!playerPos) return;

        // Facteur d'échelle adaptatif
        const scaleFactor = config.radarSize / 200;

        positions.forEach(pos => {
            const posX = Math.floor(pos.x / 32);
            const posY = Math.floor(pos.y / 32);

            const relativeX = (posX - playerPos.tileX) * 32;
            const relativeY = (posY - playerPos.tileY) * 32;

            const radarX = (config.radarSize / 2) + (relativeX / 32) * 2 * scaleFactor;
            const radarY = (config.radarSize / 2) + (relativeY / 32) * 2 * scaleFactor;

            if (radarX >= 0 && radarX <= config.radarSize && radarY >= 0 && radarY <= config.radarSize) {
                const dot = document.createElement('div');
                dot.className = 'chest-dot';
                dot.style.left = `${radarX}px`;
                dot.style.top = `${radarY}px`;

                // Ajouter les coordonnées de tuile comme attribut de données
                dot.dataset.tileX = posX;
                dot.dataset.tileY = posY;

                // Calculer la distance pour déterminer la taille du point
                const distance = Math.sqrt(relativeX * relativeX + relativeY * relativeY);
                const size = Math.max(4, Math.min(8, 8 - distance / 200));dot.style.width = `${size}px`;
                dot.style.height = `${size}px`;

                radar.appendChild(dot);
            }
        });
    }

    function updateRadarCoordinates(radar) {
        const coordinates = radar.querySelector('.radar-coordinates');
        const playerPos = getPlayerPosition();

        if (playerPos) {
            coordinates.textContent = `Position: (${playerPos.tileX}, ${playerPos.tileY})`;
        }
    }

    // Réinitialisation de la détection
    function resetDetection() {
        detectedChests = [];
        document.querySelectorAll('.chest-notification').forEach(el => el.remove());
        notificationActive = false;
        if (window.chestRadar) {
            window.chestRadar.querySelectorAll('.chest-dot').forEach(el => el.remove());
        }
        updateDetectionStatus("Détection réinitialisée");
    }

    // Fonction de configuration améliorée
    function createConfigPanel() {
        const configPanel = document.createElement('div');
        configPanel.className = 'config-panel';
        configPanel.style.display = 'none';
        configPanel.innerHTML = `
            <h3>Configuration</h3>
            <label><input type="checkbox" id="showRadar" ${config.showRadar ? 'checked' : ''}> Afficher Radar</label>
            <label><input type="checkbox" id="advancedDetection" ${config.advancedDetection ? 'checked' : ''}> Détection Avancée</label>
            <label><input type="checkbox" id="manipulatePIXI" ${config.manipulatePIXI ? 'checked' : ''}> Manipulation PIXI</label>
            <label><input type="checkbox" id="enhancedTracking" ${config.enhancedTracking ? 'checked' : ''}> Tracking Amélioré</label>
            <label>
                Taille Radar:
                <input type="range" id="radarSize" min="150" max="300" value="${config.radarSize}">
            </label>
            <label>
                Opacité Radar:
                <input type="range" id="radarOpacity" min="0" max="100" value="${config.radarOpacity * 100}">
            </label>
            <div class="debug-info">
                <button id="forceRefresh">Forcer Rafraîchissement</button>
                <button id="resetDetected">Réinitialiser</button>
                <div class="detection-status">Aucune détection récente</div>
                <div class="player-position">Position: (??, ??)</div>
            </div>
        `;

        configPanel.addEventListener('change', (e) => {
            const target = e.target;
            if (target.type === 'checkbox') {
                config[target.id] = target.checked;
                updateVisibility(target.id, target.checked);
                saveConfig(); // Sauvegarder la configuration
            } else if (target.type === 'range') {
                config[target.id] = target.id === 'radarOpacity' ? target.value / 100 : parseInt(target.value);
                updateRadarSettings(window.chestRadar);
                saveConfig(); // Sauvegarder la configuration
            }
        });

        configPanel.querySelector('#forceRefresh').addEventListener('click', () => {
            checkForChests(true); // Force un refresh
        });

        configPanel.querySelector('#resetDetected').addEventListener('click', () => {
            resetDetection();
        });

        return configPanel;
    }

    function updateDetectionStatus(message) {
        const statusEl = document.querySelector('.detection-status');
        if (statusEl) {
            statusEl.textContent = `État: ${message}`;
        }
    }

    function updatePlayerPosition() {
        const playerPos = getPlayerPosition();
        const posEl = document.querySelector('.player-position');
        if (posEl && playerPos) {
            posEl.textContent = `Position: (${playerPos.tileX}, ${playerPos.tileY}) via ${playerPos.source}`;
        }
    }

    function updateVisibility(id, visible) {
        switch(id) {
            case 'showRadar':
                document.querySelector('.chest-radar').style.display = visible ? 'block' : 'none';
                break;
        }
    }

    function updateRadarSettings(radar) {
        if (!radar) return;
        radar.style.width = `${config.radarSize}px`;
        radar.style.height = `${config.radarSize}px`;
        radar.style.backgroundColor = `rgba(0, 0, 0, ${config.radarOpacity})`;

        // Ajuster la position du joueur
        const playerDot = radar.querySelector('.player-dot');
        playerDot.style.left = `${config.radarSize / 2}px`;
        playerDot.style.top = `${config.radarSize / 2}px`;
    }

    // Création des éléments de l'interface
    function createElements() {
        const style = document.createElement('style');
        style.textContent = `
            .chest-notification {
                position: fixed;
                top: 20px;
                left: 50%;
                transform: translateX(-50%);
                background: linear-gradient(45deg, #FFD700, #FFA500);
                color: white;
                padding: 15px 25px;
                border-radius: 8px;
                z-index: 10000;
                font-weight: bold;
                box-shadow: 0 0 20px rgba(255, 215, 0, 0.5);
                animation: notification-fade 0.5s ease-in-out;
            }

            .chest-radar {
                position: fixed;
                top: 20px;
                left: 20px;
                width: 200px;
                height: 200px;
                background: rgba(0, 0, 0, 0.9);
                border: 2px solid #FFD700;
                border-radius: 50%;
                z-index: 9999;
            }

            .radar-grid {
                position: absolute;
                width: 100%;
                height: 100%;
                background-image: linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px),
                                 linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px);
                background-size: 20px 20px;
                pointer-events: none;
                border-radius: 50%;
            }

            .chest-dot {
                position: absolute;
                width: 6px;
                height: 6px;
                background: #FFD700;
                border-radius: 50%;
                box-shadow: 0 0 5px #FFA500;
                transform: translate(-50%, -50%);
                animation: pulse-dot 1.5s infinite;
            }

            .player-dot {
                position: absolute;
                width: 8px;
                height: 8px;
                background: #00FF00;
                border-radius: 50%;
                box-shadow: 0 0 5px #00FF00;
                transform: translate(-50%, -50%);
                left: 50%;
                top: 50%;
                z-index: 1;
            }

            .radar-coordinates {
                position: absolute;
                bottom: 5px;
                left: 5px;
                color: white;
                font-size: 10px;
                text-shadow: 1px 1px 1px black;
            }

            .config-panel {
                position: fixed;
                top: 20px;
                right: 20px;
                background: rgba(0, 0, 0, 0.9);
                padding: 15px;
                border-radius: 8px;
                border: 2px solid #FFD700;
                color: white;
                z-index: 10000;
            }

            .config-panel h3 {
                margin: 0 0 10px 0;
                color: #FFD700;
                text-align: center;
            }

            .config-panel label {
                display: block;
                margin: 8px 0;
                cursor: pointer;
            }

            .config-toggle {
                position: fixed;
                top: 20px;
                right: 20px;
                background: #FFD700;
                color: black;
                padding: 5px 10px;
                border-radius: 5px;
                cursor: pointer;
                z-index: 10001;
            }

            .debug-info {
                margin-top: 15px;
                padding-top: 10px;
                border-top: 1px solid rgba(255,255,255,0.2);
            }

            .detection-status, .player-position {
                margin-top: 8px;
                font-size: 0.8em;
                color: #AAFFAA;
            }

            .debug-info button {
                margin-right: 5px;
                margin-bottom: 8px;
                padding: 4px 8px;
                background: #333;
                color: white;
                border: 1px solid #555;
                border-radius: 4px;
                cursor: pointer;
            }

            .debug-info button:hover {
                background: #444;
            }

            @keyframes pulse-dot {
                0% { opacity: 1; }
                50% { opacity: 0.6; }
                100% { opacity: 1; }
            }

            @keyframes notification-fade {
                from { opacity: 0; transform: translateX(-50%) translateY(-20px); }
                to { opacity: 1; transform: translateX(-50%) translateY(0); }
            }
        `;
        document.head.appendChild(style);

        // Création du radar
        const radar = document.createElement('div');
        radar.className = 'chest-radar';
        radar.innerHTML = `
            <div class="radar-grid"></div>
            <div class="player-dot"></div>
            <div class="radar-coordinates"></div>
        `;

        // Création du panneau de configuration
        const configToggle = document.createElement('button');
        configToggle.className = 'config-toggle';
        configToggle.textContent = '⚙️';

        const configPanel = createConfigPanel();

        // Gestion des événements de configuration
        configToggle.addEventListener('click', () => {
            if (configPanel.style.display === 'none') {
                configPanel.style.display = 'block';
            } else {
                configPanel.style.display = 'none';
            }
        });

        document.body.appendChild(radar);
        document.body.appendChild(configToggle);
        document.body.appendChild(configPanel);

        return { radar, configPanel };
    }

    // Fonction principale de vérification améliorée
    function checkForChests(forceRefresh = false) {
        // Mettre à jour la position du joueur dans le panneau de config
        updatePlayerPosition();

        const detectionResult = detectChests();

        if (detectionResult) {
            const { count, positions, newChests } = detectionResult;

            // Mettre à jour le statut
            updateDetectionStatus(`${count} coffre(s) visible(s)`);

            // Si de nouveaux coffres sont détectés ou si on force un refresh
            if (newChests || forceRefresh) {
                // Afficher les visuels pour les coffres détectés mais non collectés
                if (count > 0) {
                    // Afficher une notification permanente tant que les coffres ne sont pas collectés
                    if (!notificationActive) {
                        showNotification(`🎁 ${count} coffre(s) détecté(s) !`, true);
                    }

                    if (config.showRadar) {
                        updateRadar(window.chestRadar, positions);
                        updateRadarCoordinates(window.chestRadar);
                    }
                } else {
                    // Tous les coffres ont été collectés, on supprime la notification
                    document.querySelectorAll('.chest-notification').forEach(el => el.remove());
                    notificationActive = false;

                    // Nettoyer les visuels du radar
                    window.chestRadar.querySelectorAll('.chest-dot').forEach(el => el.remove());
                }
            }
        } else if (forceRefresh) {
            updateDetectionStatus("Aucun coffre détecté");
            // Nettoyer les notifications
            document.querySelectorAll('.chest-notification').forEach(el => el.remove());
            notificationActive = false;
            window.chestRadar.querySelectorAll('.chest-dot').forEach(el => el.remove());
        }
    }

    // Initialisation
    function init() {
        // Charger la configuration sauvegardée
        loadConfig();

        const elements = createElements();
        window.chestRadar = elements.radar;
        updateRadarSettings(elements.radar);

        // Intervalle principal pour la détection des coffres
        setTimeout(() => {
            console.log("Initialisation du détecteur de coffres...");

            // Premier essai lent pour permettre le chargement du jeu
            setTimeout(() => {
                console.log("Tentative de localisation du joueur...");
                const playerPos = getPlayerPosition();
                if (playerPos) {
                    console.log(`Joueur trouvé en (${playerPos.tileX}, ${playerPos.tileY}) via ${playerPos.source}`);
                    // Si on a trouvé le joueur, on peut démarrer la détection régulière
                    setInterval(checkForChests, 1000);

                    // Intervalle pour mettre à jour les visuels
                    setInterval(() => {
                        const playerPos = getPlayerPosition();
                        if (!playerPos) return;

                        // Si des coffres sont détectés, mettre à jour leur position relative
                        if (detectedChests.length > 0 && config.showRadar) {
                            updateRadar(window.chestRadar, detectedChests);
                            updateRadarCoordinates(window.chestRadar);
                        }
                    }, 500);

                    // Détecter les changements de map/scène
                    let lastMapName = "";
                    setInterval(() => {
                        try {
                            const gameState = getGameState();
                            const currentMapName = gameState?.mapRenderer?.map?.name || "";

                            if (currentMapName && currentMapName !== lastMapName) {
                                // Carte a changé, réinitialiser la détection
                                resetDetection();
                                lastMapName = currentMapName;
                            }
                        } catch (e) {
                            // Ignorer les erreurs
                        }
                    }, 2000);
                } else {
                    console.warn("Joueur non détecté. Réessayer dans quelques secondes...");
                    // Si on n'a pas trouvé le joueur, on essaie à nouveau après un délai plus long
                    setTimeout(init, 5000);
                }
            }, 2000);
        }, 1000);
    }

    // Démarrage
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();