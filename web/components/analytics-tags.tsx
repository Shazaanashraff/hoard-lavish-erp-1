import Script from 'next/script';

/**
 * Google Analytics 4 and Microsoft Clarity, switched on only when their ids are set in the environment
 * (NEXT_PUBLIC_GA4_ID like G-XXXXXXX, NEXT_PUBLIC_CLARITY_ID like abcd1234ef). Nothing loads in the preview.
 * The first-party tracker (components/track.tsx) keeps running either way.
 */
const GA4 = /^G-[A-Z0-9]{4,16}$/.test(process.env.NEXT_PUBLIC_GA4_ID ?? '') ? process.env.NEXT_PUBLIC_GA4_ID! : null;
const CLARITY = /^[a-z0-9]{6,16}$/.test(process.env.NEXT_PUBLIC_CLARITY_ID ?? '') ? process.env.NEXT_PUBLIC_CLARITY_ID! : null;

export function AnalyticsTags() {
  return (
    <>
      {GA4 && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA4}`} strategy="afterInteractive" />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${GA4}');`}
          </Script>
        </>
      )}
      {CLARITY && (
        <Script id="clarity" strategy="afterInteractive">
          {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${CLARITY}");`}
        </Script>
      )}
    </>
  );
}
