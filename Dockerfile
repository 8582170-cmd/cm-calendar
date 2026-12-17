# שרת הבקשות הכבדות (server/heavy.js) ל-Google Cloud Run. אין תלויות npm: רק Node
FROM node:22-slim
WORKDIR /app
COPY api ./api
COPY server ./server
COPY assets/plans.js assets/auction-price.js assets/yz.js ./assets/
COPY sitemap.xml ./
ENV NODE_ENV=production
CMD ["node", "server/heavy.js"]
