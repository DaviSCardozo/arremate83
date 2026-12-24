FROM mcr.microsoft.com/dotnet/sdk:10.0 AS codigo
WORKDIR /api
COPY . .
RUN dotnet restore

# Roda os testes sem precisar do .NET instalado na máquina.
FROM codigo AS testes
ENTRYPOINT ["dotnet", "test", "--no-restore"]
