import { Head, Html, Main, NextScript } from 'next/document';

export default function Document() {
	return (
		<Html lang="en">
			<Head>
				<meta name="color-scheme" content="dark" />
			</Head>
			<body>
				<Main />
				<NextScript />
			</body>
		</Html>
	);
}
