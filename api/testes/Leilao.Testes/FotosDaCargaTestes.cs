using System.Text.RegularExpressions;

namespace Leilao.Testes;

public class FotosDaCargaTestes
{
    [Fact]
    public void Toda_foto_citada_na_carga_existe_e_tem_ate_150_KB()
    {
        var raiz = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(raiz.FullName, "db", "02_carga.sql")))
            raiz = raiz.Parent ?? throw new FileNotFoundException("Não encontrei db/02_carga.sql acima da pasta dos testes.");

        // Os pares ('título%', 'nome') do UPDATE das fotos.
        var nomes = Regex.Matches(File.ReadAllText(Path.Combine(raiz.FullName, "db", "02_carga.sql")), @"\('[^']*%[^']*',\s*'([a-z-]+)'\)")
            .Select(par => par.Groups[1].Value)
            .ToList();

        Assert.NotEmpty(nomes);
        Assert.All(nomes, nome =>
        {
            var foto = new FileInfo(Path.Combine(raiz.FullName, "web", "public", "lotes", $"{nome}.webp"));
            Assert.True(foto.Exists, $"Falta web/public/lotes/{nome}.webp");
            Assert.InRange(foto.Length, 1, 150_000);
        });
    }
}
