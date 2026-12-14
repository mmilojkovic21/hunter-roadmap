# Produkcija (faza 4): jedan kontejner, API sa izgrađenim React-om u wwwroot, kao u Zalihama.
# Kontekst je koren repoa (deploy/docker-compose.yml). Lokalno se i dalje koriste api/Dockerfile i web/Dockerfile.

# 1. React build
FROM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# 2. API build; prvo projektni fajlovi, pa se restore ponavlja samo kad se zavisnosti promene (vodič, pogl. 35)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY api/src/Hunter.Core/Hunter.Core.csproj src/Hunter.Core/
COPY api/src/Hunter.Api/Hunter.Api.csproj src/Hunter.Api/
RUN dotnet restore src/Hunter.Api/Hunter.Api.csproj
COPY api/src/ src/
RUN dotnet publish src/Hunter.Api/Hunter.Api.csproj -c Release -o /app --no-restore

# 3. Runtime
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /app ./
COPY --from=web /web/dist ./wwwroot
# Paketi su u image-u, ne u volumenu: commit koji menja samo sadržaj tako menja image, pa ga deploy
# zaista pokrene i API uveze novu verziju (podrazumevana putanja je /app/packs).
COPY packs/ ./packs/
# Ključevi kolačića prijave idu u volumen montiran ovde. Folder se pravi sa vlasnikom app,
# pa nov volumen preuzima tog vlasnika i aplikacija (ne root) može da piše (vodič, pogl. 40).
RUN mkdir -p /data/keys && chown "$APP_UID" /data/keys
USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "Hunter.Api.dll"]
