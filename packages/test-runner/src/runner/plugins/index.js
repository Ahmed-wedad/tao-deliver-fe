// SPDX-FileCopyrightText: 2012-2026 Open Assessment Technologies S.A.
// Copyright (C) 2020-2024 (original work) Open Assessment Technologies SA ;
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-TAO-Commercial-License

// Side-effect import to ensure the OpenProctor plugin is part of the rollup
// module graph so @rollup/plugin-dynamic-import-vars includes it in the
// generated plugin loader map (otherwise the runtime import of
// ./runner/plugins/openproctor/plugin.js fails with "Unknown variable dynamic import").
import './openproctor/plugin.js';

export { default as titlePlugin } from './content/title/plugin.js';
export { default as menuPanelPlugin } from './panel/menu/plugin.js';
export { default as a11yMenuPanelPlugin } from './panel/a11y/plugin.js';
export { default as settingsPlugin } from './settings/plugin';
export { default as jumpMenuPlugin } from './navigation/jumpMenu/plugin.js';
export { default as navigatorPlugin } from './navigation/navigator/plugin.js';
export { default as areaHiderPlugin } from './layout/areaHider/plugin.js';
export { default as customUIStylesPlugin } from './layout/customUIStyles/plugin.js';
export { default as reviewNavigatorPlugin } from './navigation/reviewNavigator/plugin.js';
export { default as localItemStatePlugin } from './localItemState/plugin.js';
export { default as scratchpadPlugin } from './tools/scratchpad/plugin.js';
export { default as preloadNextItemAssetsPlugin } from './navigation/preload/nextItemAssets/plugin.js';
export { default as highlighterPlugin } from './tools/highlighter/plugin.js';
export { default as readAloudPlugin } from './tools/readAloud/plugin.js';
export { default as lineReaderPlugin } from './tools/lineReader/plugin.js';
export { default as fullscreenPlugin } from './tools/fullscreen/plugin.js';
export { default as calculatorPlugin } from './tools/calculator/plugin.js';
export { default as printPlugin } from './tools/print/plugin.js';
export { default as notifyPlugin } from './integration/notify/plugin.js';
export { default as warnBeforeLeavingPlugin } from './navigation/warnBeforeLeaving/plugin.js';
export { default as proctoringPlugin } from './proctoring/plugin.js';
export { default as eventsForwarderPlugin } from './integration/eventsForwarder/plugin.js';
export { default as disableCommandsPlugin } from './security/disableCommands/plugin.js';
export { default as disableRightClickPlugin } from './security/disableRightClick/plugin.js';
export { default as forceFullscreenPlugin } from './security/forceFullscreen/plugin.js';
export { default as preventScreenshotPlugin } from './security/preventScreenshot/plugin.js';
export { default as pauseOnBlurPlugin } from './security/pauseOnBlur/plugin.js';
export { default as sharePCIStatePlugin } from './sharePCIState/plugin.js';
export { default as PCINavigationHelperPlugin } from './navigation/PCINavigationHelper/plugin.js';
export { default as lifecycleEventsPlugin } from './integration/lifecycleEvents/plugin.js';
export { default as anchorBaseUrlConverterPlugin } from './content/anchorBaseUrlConverter/plugin.js';
export { default as bookletExportPlugin } from './export/bookletExport/plugin.js';
export { default as inlineCommentsPlugin } from './tools/inlineComments/plugin.js';
export { default as preventDropToInputPlugin } from './tools/preventDropToInput/plugin.js';
export { default as attachmentsPlugin } from './content/attachments/plugin.js';
export { default as openproctorPlugin } from './openproctor/plugin.js';
