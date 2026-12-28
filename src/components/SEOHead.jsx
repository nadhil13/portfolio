import { useEffect } from 'react';

const SEOHead = ({
  title = 'Muhammad Nadhil Arsy Al-Wafi | Software Engineering, Data/AI & QA Portfolio',
  description = 'Informatics Engineering student at Institut Teknologi PLN (GPA 3.81/4.00). Projects: PERFORMA ITPLN, SIPETRI QA, and PLN ULP Tabing Warehouse App. Available for software, data/AI, QA and product internships from January 2027, ready for Jakarta.',
  keywords = 'Muhammad Nadhil Arsy Al-Wafi, ITPLN, software engineering intern, full-stack developer, React, Vite, Node.js, SQLite, Firebase, Python, QA, Google Cloud, portfolio',
  image = 'https://portfolio-omega-ten-o1q0isz57l.vercel.app/depan.png',
  url = 'https://portfolio-omega-ten-o1q0isz57l.vercel.app',
  type = 'website'
}) => {
  useEffect(() => {
    document.title = title;

    const updateMetaTag = (name, content, property = false) => {
      const selector = property ? `meta[property="${name}"]` : `meta[name="${name}"]`;
      let meta = document.querySelector(selector);
      if (!meta) {
        meta = document.createElement('meta');
        if (property) meta.setAttribute('property', name);
        else meta.setAttribute('name', name);
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', content);
    };

    const baseUrl = url.replace(/\/$/, '');
    const pageUrl = `${baseUrl}${window.location.pathname === '/' ? '/' : window.location.pathname}`;

    updateMetaTag('description', description);
    updateMetaTag('keywords', keywords);
    updateMetaTag('author', 'Muhammad Nadhil Arsy Al-Wafi');
    updateMetaTag('robots', 'index, follow');

    updateMetaTag('og:title', title, true);
    updateMetaTag('og:description', description, true);
    updateMetaTag('og:image', image, true);
    updateMetaTag('og:url', pageUrl, true);
    updateMetaTag('og:type', type, true);
    updateMetaTag('og:site_name', 'Muhammad Nadhil Arsy Al-Wafi', true);

    updateMetaTag('twitter:card', 'summary_large_image');
    updateMetaTag('twitter:title', title);
    updateMetaTag('twitter:description', description);
    updateMetaTag('twitter:image', image);

    const structuredData = {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: 'Muhammad Nadhil Arsy Al-Wafi',
      description,
      url: `${baseUrl}/`,
      email: 'mailto:nadhilarsy@gmail.com',
      image,
      sameAs: [
        'https://www.linkedin.com/in/muhammadnadhilarsy/',
        'https://github.com/nadhil13',
        'https://www.instagram.com/_ndlasy'
      ],
      jobTitle: 'Informatics Engineering Student & Software Developer',
      affiliation: {
        '@type': 'CollegeOrUniversity',
        name: 'Institut Teknologi PLN'
      }
    };

    let script = document.querySelector('script[type="application/ld+json"]');
    if (!script) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(structuredData);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = pageUrl;
  }, [title, description, keywords, image, url, type]);

  return null;
};

export default SEOHead;
