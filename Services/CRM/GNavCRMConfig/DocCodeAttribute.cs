namespace CRM.CRMConfig
{
    public class DocCodeAttribute : Attribute
    {
        private readonly string name;
        public string Name => name;
        public DocCodeAttribute(string name)
        {
            this.name = name;
        }
    }
}
