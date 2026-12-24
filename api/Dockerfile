FROM mcr.microsoft.com/dotnet/sdk:10.0 AS codigo
WORKDIR /api
COPY . .
RUN dotnet restore

# Roda os testes sem precisar do .NET instalado na máquina.
FROM codigo AS testes
ENTRYPOINT ["dotnet", "test", "--no-restore"]

FROM codigo AS publicado
RUN dotnet publish src/Leilao.Api -c Release -o /publicado

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS api
WORKDIR /app
COPY --from=publicado /publicado .
USER $APP_UID
ENTRYPOINT ["dotnet", "Leilao.Api.dll"]
