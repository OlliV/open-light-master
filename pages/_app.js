import 'components/evangelion/styles/evangelion.css';
import 'components/evangelion/styles/evangelion-themes.css';
import 'components/evangelion/styles/evangelion-sync.css';
import 'components/ui/ui.css';
import '../styles/globals.css';
import { EvaPostLayer } from 'components/evangelion/post/post-layer';
import { EvaShell } from 'components/evangelion/shell';
import { loadConfig } from 'lib/global';
import PropTypes from 'prop-types';
import { useEffect } from 'react';

/** EVA-UI theme: "original" | "modern" | "mono". */
const THEME = 'modern';

function App({ Component, pageProps }) {
	// Saved settings and memory live in localStorage, which the server can't read: load them
	// after hydration so the first render matches the server's HTML.
	useEffect(() => loadConfig(), []);

	return (
		<EvaShell theme={THEME}>
			{/* WebGPU grain, vignette and bloom; press P to toggle, ?post=0 to start without it. */}
			<EvaPostLayer theme={THEME} />
			<Component {...pageProps} />
		</EvaShell>
	);
}

export default App;

App.propTypes = {
	Component: PropTypes.elementType.isRequired,
	pageProps: PropTypes.object.isRequired,
};
