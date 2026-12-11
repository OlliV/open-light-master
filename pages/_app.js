import 'components/evangelion/styles/evangelion.css';
import 'components/evangelion/styles/evangelion-themes.css';
import 'components/ui/ui.css';
import '../styles/globals.css';
import { EvaPostLayer } from 'components/evangelion/post/post-layer';
import { EvaShell } from 'components/evangelion/shell';
import PropTypes from 'prop-types';

/** EVA-UI theme: "original" | "modern" | "mono". */
const THEME = 'modern';

function App({ Component, pageProps }) {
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
