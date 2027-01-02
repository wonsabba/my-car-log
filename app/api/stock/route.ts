// app/api/stock/route.ts
import { NextResponse } from 'next/server';

type YahooSearchResponse = {
  quotes?: Array<{ symbol?: string }>;
};

type YahooChartResponse = {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
      };
    } | null> | null;
  };
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tickerInput = searchParams.get('ticker');

  if (!tickerInput) return NextResponse.json({ error: 'No ticker' }, { status: 400 });

  try {
    let ticker = tickerInput;
    if (/^\d{6}$/.test(tickerInput)) {
      const searchUrl = new URL('https://query1.finance.yahoo.com/v1/finance/search');
      searchUrl.searchParams.set('q', tickerInput);
      searchUrl.searchParams.set('quotesCount', '10');
      searchUrl.searchParams.set('newsCount', '0');

      const searchResponse = await fetch(searchUrl);
      if (!searchResponse.ok) {
        return NextResponse.json({ error: 'Ticker lookup failed' }, { status: 502 });
      }

      const searchData: YahooSearchResponse = await searchResponse.json();
      const match = searchData.quotes?.find(quote =>
        quote.symbol === `${tickerInput}.KS` || quote.symbol === `${tickerInput}.KQ`
      );
      if (!match?.symbol) {
        return NextResponse.json({ error: 'Ticker not found' }, { status: 404 });
      }
      ticker = match.symbol;
    }

    const response = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1m&range=1d`
    );
    if (!response.ok) {
      return NextResponse.json({ error: 'Quote fetch failed' }, { status: 502 });
    }

    const data: YahooChartResponse = await response.json();
    const meta = data.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') {
      return NextResponse.json({ error: 'Quote unavailable' }, { status: 502 });
    }

    const price = meta.regularMarketPrice;
    const previousClose = meta.chartPreviousClose ?? meta.previousClose ?? null;
    return NextResponse.json({ price, previousClose });
  } catch (error) {
    console.error('Stock quote lookup failed:', error);
    return NextResponse.json({ error: 'Fetch failed' }, { status: 500 });
  }
}